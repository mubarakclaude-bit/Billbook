// The opening: the CurtainDesk mark on two blue curtains that slide apart to show the app.
// Pure HTML and CSS, drawn with the page itself, so it never waits for the app's code or slows anything:
// about one second, once per visit (sessionStorage), skipped with a tap, and left out for people who
// turn off animations in their phone's settings.

const SKIP = `try{if(sessionStorage.getItem("cd-intro"))document.documentElement.classList.add("no-intro");else sessionStorage.setItem("cd-intro","1")}catch(e){}document.addEventListener("pointerdown",function(e){var i=e.target&&e.target.closest&&e.target.closest(".intro");if(i)i.style.display="none"},{once:false})`;

export function Intro() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SKIP }} />
      <div className="intro" aria-hidden="true">
        <div className="intro-panel intro-left" />
        <div className="intro-panel intro-right" />
        <div className="intro-mark">
          <svg viewBox="0 0 100 100" width="76" height="76">
            <rect width="100" height="100" rx="24" fill="#fff" />
            <rect x="14" y="22" width="72" height="6" rx="3" fill="#0176d3" />
            <path d="M20 28h27L30 56l6 24H20z M80 28H53l17 28-6 24h16z" fill="#0176d3" />
          </svg>
          <span>CurtainDesk</span>
        </div>
      </div>
    </>
  );
}
