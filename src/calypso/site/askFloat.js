import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { requestFloatAnswer } from '../ask/askFloat.functions';
import { hasBadWords, KEEP_IT_KIND } from '../ask/askValidation';

// Questions to start with, and after each answer the next ones not asked yet.
function suggestions(f) {
  const since = Number((f.launched ?? f.time).slice(0, 4));
  return [
    'What stands out in its newest dive?',
    'Is this dive unusual for this float?',
    since < new Date().getUTCFullYear() - 1 && `How has the water it meets changed since ${since}?`,
    'How deep is the mixed layer, and why?',
    'How do the seasons show here?',
    'Is this water salty or fresh, and why?',
    'What can’t this float tell me?',
  ].filter(Boolean);
}

// A tag for this visit (kept until the tab closes), e.g. "blue-otter-42",
// so saved questions from one visit can be grouped. Not linked to anything.
const WORDS_A = ['blue', 'deep', 'salty', 'calm', 'cold', 'warm', 'quiet', 'bright', 'misty', 'tidal'];
const WORDS_B = ['otter', 'kelp', 'squid', 'gull', 'reef', 'whale', 'shell', 'crab', 'wave', 'seal'];
function sessionTag() {
  try {
    let tag = sessionStorage.getItem('oa-session');
    if (!tag) {
      const r = (n) => Math.floor(Math.random() * n);
      tag = `${WORDS_A[r(10)]}-${WORDS_B[r(10)]}-${String(r(100)).padStart(2, '0')}`;
      sessionStorage.setItem('oa-session', tag);
    }
    return tag;
  } catch {
    return null;
  }
}

// "Ask about this float": the research assistant beside the float's numbers.
// Reads the selection signal, never writes it. History resets every
// time a different float is picked.
export function wireAskFloat(sheet, floats) {
  const box = document.createElement('section');
  box.className = 'oa-ask';
  box.innerHTML = `
    <div class="oa-ask-head">
      <h3 class="oa-ask-title">Ask about this float</h3>
      <button type="button" class="oa-ask-reset" hidden>Reset</button>
      <span class="oa-ask-hint">An AI research assistant that reads this float’s own numbers. Questions are saved for this research project.</span>
    </div>
    <ol class="oa-ask-log" aria-live="polite"></ol>
    <div class="oa-ask-chips"></div>
    <form class="oa-ask-form">
      <input class="oa-ask-input" name="q" maxlength="400" autocomplete="off"
        placeholder="Ask a question" aria-label="Ask a question about this float" />
      <button class="oa-ask-send" type="submit">Ask</button>
    </form>
  `;
  sheet.part('ask').appendChild(box);
  const log = box.querySelector('.oa-ask-log');
  const chips = box.querySelector('.oa-ask-chips');
  const form = box.querySelector('.oa-ask-form');
  const input = box.querySelector('.oa-ask-input');
  const send = box.querySelector('.oa-ask-send');
  const reset = box.querySelector('.oa-ask-reset');

  let history = [];
  let token = 0;
  let busy = false;
  const asked = new Set();

  function addTurn(role, text, cls = '') {
    const li = document.createElement('li');
    li.className = `oa-ask-turn oa-ask-${role} ${cls}`.trim();
    li.textContent = text;
    log.appendChild(li);
    li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return li;
  }

  async function ask(question) {
    const q = question.trim();
    if (!q || busy || selectedFloatId.value == null) return;
    busy = true;
    send.disabled = true;
    input.value = '';
    asked.add(q);
    chips.replaceChildren();
    const myToken = token;
    addTurn('user', q);
    reset.hidden = false;
    const pending = addTurn('assistant', sheet.allDives ? 'Looking through its dives' : 'Reading its newest dive', 'oa-ask-pending');
    try {
      const data = { wmo: selectedFloatId.value, question: q, history, session: sessionTag(), allDives: !!sheet.allDives };
      // If all dives are too much for the server, the newest one will do.
      const res = await requestFloatAnswer({ data }).catch((e) => {
        if (!data.allDives) throw e;
        return requestFloatAnswer({ data: { ...data, allDives: false } });
      });
      if (myToken !== token) return;
      pending.classList.remove('oa-ask-pending');
      if ('answer' in res) {
        pending.textContent = res.answer;
        const basis = document.createElement('li');
        basis.className = 'oa-ask-basis';
        basis.textContent = res.basis;
        pending.after(basis);
        history = [...history, { role: 'user', text: q }, { role: 'assistant', text: res.answer }].slice(-6);
      } else {
        pending.textContent = res.error;
        pending.classList.add('oa-ask-error');
      }
    } catch {
      if (myToken !== token) return;
      pending.classList.remove('oa-ask-pending');
      pending.classList.add('oa-ask-error');
      pending.textContent = 'Could not reach the server. Try again in a bit.';
    } finally {
      if (myToken === token) {
        busy = false;
        send.disabled = false;
        offer();
      }
    }
  }

  function offer() {
    const f = floats.find((x) => x.wmo === selectedFloatId.value);
    chips.replaceChildren(...(f ? suggestions(f) : []).filter((q) => !asked.has(q)).slice(0, 3).map((q) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'oa-ask-chip';
      b.textContent = q;
      return b;
    }));
  }
  const onChip = (e) => {
    const b = e.target.closest('.oa-ask-chip');
    if (b) ask(b.textContent);
  };
  const onSubmit = (e) => {
    e.preventDefault();
    // Said beside the box, so the question can be changed. The server checks too.
    if (hasBadWords(input.value)) {
      input.setCustomValidity(KEEP_IT_KIND);
      input.reportValidity();
    } else ask(input.value);
  };
  const onInput = () => input.setCustomValidity('');
  input.addEventListener('input', onInput);
  chips.addEventListener('click', onChip);
  form.addEventListener('submit', onSubmit);

  // Start the conversation over: used by Reset, and whenever a different
  // float is picked. A reply still on its way is ignored (token changes).
  const clear = () => {
    token++;
    history = [];
    busy = false;
    send.disabled = false;
    log.replaceChildren();
    asked.clear();
    offer();
    reset.hidden = true;
    input.value = '';
    input.setCustomValidity('');
  };
  const onReset = () => { clear(); input.focus(); };
  reset.addEventListener('click', onReset);

  const stop = effect(() => {
    void selectedFloatId.value; // a new float, a new conversation
    clear();
  });

  return () => {
    stop();
    chips.removeEventListener('click', onChip);
    reset.removeEventListener('click', onReset);
    form.removeEventListener('submit', onSubmit);
    box.remove();
  };
}
