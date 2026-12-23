import { Sea } from "@/calypso/Sea";

// The foot of both pages.
export function Footer() {
  return (
    <footer className="oa-footer">
      <p className="oa-footer-names">Bhavishya Srivastava</p>
      <p className="oa-footer-meta">My junior year research project, Fall 2026</p>
      <p>
        <a href="#top" className="oa-backtop">
          Back to top &#8593;
        </a>
      </p>
      <Sea />
    </footer>
  );
}
