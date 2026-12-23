// The waves at the bottom of a page. site/shells.js puts seashells on them.
export function Sea() {
  return (
    <div className="oa-footer-sea" aria-hidden="true">
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none">
        <path
          className="oa-wave oa-wave-1"
          d="M0 40 Q150 20 300 40 T600 40 T900 40 T1200 40 V120 H0Z"
        />
        <path
          className="oa-wave oa-wave-2"
          d="M0 62 Q150 44 300 62 T600 62 T900 62 T1200 62 V120 H0Z"
        />
        <path
          className="oa-wave oa-wave-3"
          d="M0 84 Q150 70 300 84 T600 84 T900 84 T1200 84 V120 H0Z"
        />
      </svg>
    </div>
  );
}
