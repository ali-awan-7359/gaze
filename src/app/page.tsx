import { ReadingHeadline } from "@/components/ReadingHeadline";
import Link from "next/link";

const SNIPPET = `<script type="module" src="https://your-gaze-address/sdk/gaze.js"
        data-site="your-site-id"></script>

<button data-gaze-start>Help us improve this page</button>`;

export default function Home() {
  return (
    <>
      <section className="black hero">
        <div className="wrap" style={{ width: "100%" }}>
          <ReadingHeadline text="See what people actually read" />
          <p className="lead">
            Gaze turns an ordinary webcam into a reading heatmap for any web page. People choose to take part, and the video
            never leaves their browser.
          </p>
          <div className="actions">
            <Link className="button" href="/try">Try it on yourself</Link>
            <Link className="quiet" href="/d/demo">See live results</Link>
          </div>
        </div>
      </section>

      <section className="white band">
        <div className="wrap split">
          <h2>Clicks show what people did. Eyes show what they saw.</h2>
          <ol className="steps">
            <li><h3>They say yes</h3><p>Nothing loads and no camera turns on until someone agrees. A label stays on screen the whole time, with a button to stop.</p></li>
            <li><h3>They follow 13 dots</h3><p>Nine teach Gaze how their eyes move. The last four are a test, so every session comes with its own measured error.</p></li>
            <li><h3>They just read</h3><p>Gaze works out where their eyes rest, and adds that time to the part of the page they were looking at.</p></li>
            <li><h3>You watch it arrive</h3><p>Your dashboard fills in while they read: which parts held people, and which ones they never reached.</p></li>
          </ol>
        </div>
      </section>

      <section className="black band">
        <div className="wrap split">
          <div className="stack">
            <h2>It knows the paragraph, not the word</h2>
            <p className="soft">
              A webcam sees your iris as a handful of pixels, so there is a limit to what it can tell. Gaze measures that limit for each
              reader and works within it.
            </p>
            <p className="soft">
              When a look lands near the edge of two paragraphs, both get a share of the time, in proportion to the odds. If the test
              dots show the tracking barely beats a guess, Gaze says so and records nothing.
            </p>
          </div>
          <figure>
            <svg className="scale" viewBox="0 0 640 330" role="img" aria-label="A look near the border of two paragraphs. The blur around it covers more of the first, so the first gets more of the time.">
              <defs><radialGradient id="g"><stop offset="0" stopColor="#a5dabb" stopOpacity=".95" /><stop offset=".5" stopColor="#1b664c" stopOpacity=".8" /><stop offset="1" stopColor="#1b664c" stopOpacity="0" /></radialGradient></defs>
              {[20, 44, 68, 92, 116].map((y, i) => <rect key={y} x="0" y={y} width={i === 4 ? 250 : 430} height="10" fill="#4a4a4a" />)}
              {[186, 210, 234, 258, 282].map((y, i) => <rect key={y} x="0" y={y} width={i === 4 ? 310 : 430} height="10" fill="#4a4a4a" />)}
              <circle cx="215" cy="130" r="112" fill="url(#g)" />
              <circle cx="215" cy="130" r="5" fill="#fff" />
              <text x="462" y="78">Gets most of it</text>
              <text x="462" y="244">Gets the rest</text>
            </svg>
          </figure>
        </div>
      </section>

      <section className="white band">
        <div className="wrap split">
          <div className="stack">
            <h2>One tag and a button</h2>
            <p className="soft">The tag is under 1 KB. The vision model only downloads for people who agree to take part.</p>
            <div className="actions"><Link className="button" href="/new">Add your site</Link></div>
          </div>
          <pre tabIndex={0} aria-label="Code to add to your page"><code>{SNIPPET}</code></pre>
        </div>
      </section>
    </>
  );
}
