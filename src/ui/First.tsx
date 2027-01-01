/** The first screen, minus the figure. The build also writes it into the HTML, so it is there before any script has run. */
export function Hero({ onStart, onExample }: { onStart?: () => void; onExample?: () => void }) {
  return (
    <>
      <nav className="links">
        <a href="#how">How it works</a>
        <a href="#accuracy">How close</a>
        <a href="#questions">Questions</a>
        <a href="https://github.com/bhnsadhu/caliper">Code</a>
      </nav>
      <section className="hero" data-part="top">
        <div className="hero-words">
          <h1>Your body fat, from one photo</h1>
          <p className="lead">Caliper finds your outline, measures it, and tells you the number and how far off it could be. The photo never leaves your phone.</p>
          <p className="actions">
            <button className="go" onClick={onStart}>
              Take a photo
            </button>
            <button className="plain" onClick={onExample}>
              Try it on an example
            </button>
          </p>
        </div>
      </section>
    </>
  );
}

/** One word, cut where the stage meets the page, so each half has the colour that reads on its side. */
export function Wordmark() {
  return (
    <p className="wordmark" aria-hidden="true">
      <span>
        <b>caliper</b>
      </span>
      <span>
        <b>caliper</b>
      </span>
    </p>
  );
}

export function First() {
  return (
    <main>
      <div className="split" data-step="home">
        <div className="stage" />
        <div className="column">
          <Hero />
        </div>
        <Wordmark />
      </div>
    </main>
  );
}
