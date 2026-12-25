/** The piece people read. Each part is named, so the results read like a sentence. */
export function Article() {
  return (
    <div className="article-body">
      <h2 data-gaze="Headline">Your eyes are lying to you about how you read</h2>
      <p data-gaze="Opening">
        It feels like your eyes glide along this line. They don&rsquo;t. They jump, stop for about a quarter of a second, and jump
        again. You only take in words during the stops.
      </p>
      <p data-gaze="The blackout">
        During each jump the image on your retina is a smear, and your brain turns the volume down on it. You are close to blind
        several times a second, and nobody tells you.
      </p>
      <figure data-gaze="The drawing">
        <svg viewBox="0 0 720 170" role="img" aria-label="A line of text with the eye's stops marked above it. It skips short words and goes back once.">
          <text x="0" y="128" fontSize="27" fill="#050505" textLength="720">The fox looked at the river and then at the bridge</text>
          <g fill="none" stroke="#1b664c" strokeWidth="2">
            <path d="M70 86 Q113 34 156 86 M156 86 Q240 20 325 86 M325 86 Q382 40 440 86 M440 86 Q552 8 664 86" />
            <path d="M664 146 Q495 186 325 146" strokeDasharray="5 5" />
          </g>
          <g fill="#1b664c"><circle cx="70" cy="90" r="8" /><circle cx="156" cy="90" r="11" /><circle cx="325" cy="90" r="13" /><circle cx="440" cy="90" r="7" /><circle cx="664" cy="90" r="12" /></g>
        </svg>
      </figure>
      <h3 data-gaze="Skipping heading">You skip a lot of words</h3>
      <p data-gaze="Skipping">
        Skilled readers never look straight at about a third of the words on a page. Short, common ones like &ldquo;the&rdquo; get
        caught in the corner of the eye. Long or surprising words hold you for longer, which is why a rhinoceros in a sentence slows
        you down.
      </p>
      <h3 data-gaze="Going back heading">You go back more than you think</h3>
      <p data-gaze="Going back">
        Around one jump in ten goes backwards, to check something you half understood. Harder writing sends people back more often.
        That makes going back a decent sign that a sentence needs another draft.
      </p>
      <h3 data-gaze="The thumb heading">Hold out your thumb</h3>
      <p data-gaze="The thumb">
        At arm&rsquo;s length, your thumbnail covers roughly the only part of the world you see in full detail. Everything else is a
        soft guess, kept fresh by all that jumping around. It&rsquo;s also why where you look says so much about what you&rsquo;re
        thinking about.
      </p>
    </div>
  );
}
