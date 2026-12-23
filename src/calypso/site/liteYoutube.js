// Click-to-load YouTube video. Shows YouTube's thumbnail with a play
// button and only adds the iframe (and YouTube's cookies) on click.
export function createLiteYoutube(videoId, title) {
  const wrap = document.createElement('div');
  wrap.className = 'oa-lite-yt';

  const thumb = document.createElement('button');
  thumb.className = 'oa-lite-yt-thumb';
  thumb.type = 'button';
  thumb.setAttribute('aria-label', `Play video: ${title}`);
  thumb.style.backgroundImage = `url(https://img.youtube.com/vi/${videoId}/hqdefault.jpg)`;

  const playIcon = document.createElement('span');
  playIcon.className = 'oa-lite-yt-play';
  playIcon.textContent = '\u25B6';
  thumb.appendChild(playIcon);

  const caption = document.createElement('span');
  caption.className = 'oa-lite-yt-caption';
  caption.textContent = title;
  thumb.appendChild(caption);

  thumb.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    iframe.title = title;
    iframe.frameBorder = '0';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    wrap.replaceChild(iframe, thumb);
  });

  wrap.appendChild(thumb);
  return wrap;
}
