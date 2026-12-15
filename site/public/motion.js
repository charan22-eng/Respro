const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const track = document.querySelector('.ticker-track');
const toggle = document.querySelector('.ticker-toggle');

// Two identical halves, each wide enough to fill even a large desktop.
for (let i = 0; i < 3; i++) {
  const copy = track.firstElementChild.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  track.append(copy);
}
track.classList.add('looping');
toggle.hidden = false;
toggle.addEventListener('click', () => {
  const paused = track.classList.toggle('paused');
  toggle.setAttribute('aria-label', paused ? 'Resume ticker' : 'Pause ticker');
});

function typeCommands(terminal) {
  const commands = terminal.querySelector('.terminal-commands');
  const lines = commands.querySelectorAll('p:not(.terminal-link), code span');
  const output = document.createElement('div');
  output.className = 'typed-output';
  output.setAttribute('aria-hidden', 'true');
  commands.append(output);
  commands.classList.add('typing');

  let timer;
  function finish() {
    clearTimeout(timer);
    output.remove();
    commands.classList.remove('typing');
    terminal.removeEventListener('pointerdown', finish);
    terminal.removeEventListener('focusin', finish);
    motion.removeEventListener('change', finish);
  }
  terminal.addEventListener('pointerdown', finish);
  terminal.addEventListener('focusin', finish);
  motion.addEventListener('change', finish);

  function typeLine(index) {
    const source = lines[index];
    if (!source) return finish();
    const comment = source.matches('p');
    const line = document.createElement(comment ? 'p' : 'div');
    if (!comment) line.className = 'typed-command';
    output.append(line);
    const text = source.textContent;
    const start = performance.now();
    function type() {
      const length = Math.floor((performance.now() - start) / (comment ? 10 : 18)) + 1;
      line.textContent = text.slice(0, length);
      timer = length < text.length
        ? setTimeout(type, 16)
        : setTimeout(() => typeLine(index + 1), 150);
    }
    type();
  }
  typeLine(0);
}

if (motion.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      target.classList.remove('waiting');
      if (target.matches('.terminal:not(:focus-within)') && motion.matches) typeCommands(target);
    }
  });
  const blocks = document.querySelectorAll(
    '.section > .eyebrow, .section > h2, .release-layout, .terminal, .feature, .requirements, .footer h2'
  );
  for (const block of blocks) {
    block.classList.add('reveal', 'waiting');
    observer.observe(block);
  }
  motion.addEventListener('change', () => {
    observer.disconnect();
    for (const block of blocks) block.classList.remove('waiting');
  }, { once: true });
}
