(() => {
  const canvas = document.querySelector(".molecule");
  const context = canvas.getContext("2d");
  if (!context) return;

  const carbon = {radius: 20, colors: ["#a7a29b", "#635e58", "#302d2b"]};
  const oxygen = {radius: 20, colors: ["#ff9b76", "#d74a36", "#721d20"]};
  const hydrogen = {radius: 13, colors: ["#fffdfa", "#e2d8ca", "#928880"]};

  // Acetone has a planar carbonyl group and two methyl groups.
  const atoms = [
    [0, 0, 0, carbon], [0, -1.22, 0, oxygen],
    [-1.30, 0.75, 0, carbon], [1.30, 0.75, 0, carbon],
    [-2.08, 0.02, 0, hydrogen], [-1.42, 1.38, 0.89, hydrogen], [-1.42, 1.38, -0.89, hydrogen],
    [2.08, 0.02, 0, hydrogen], [1.42, 1.38, 0.89, hydrogen], [1.42, 1.38, -0.89, hydrogen],
  ];
  const bonds = [[0, 1, 2], [0, 2, 1], [0, 3, 1], [2, 4, 1], [2, 5, 1], [2, 6, 1],
    [3, 7, 1], [3, 8, 1], [3, 9, 1]];

  function drawAtom({x, y, radius, colors}) {
    const light = context.createRadialGradient(x - radius * 0.34, y - radius * 0.4,
      radius * 0.08, x, y, radius);
    light.addColorStop(0, colors[0]);
    light.addColorStop(0.52, colors[1]);
    light.addColorStop(1, colors[2]);
    context.fillStyle = light;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function drawBond(start, end, count) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;

    const offsets = count === 2 ? [-4, 4] : [0];
    context.strokeStyle = "#aba194";
    context.lineWidth = count === 2 ? 5 : 7;
    context.lineCap = "round";
    for (const offset of offsets) {
      const x = (-dy / length) * offset;
      const y = (dx / length) * offset;
      context.beginPath();
      context.moveTo(start.x + x, start.y + y);
      context.lineTo(end.x + x, end.y + y);
      context.stroke();
    }
  }

  function render(angle) {
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const projected = atoms.map(([x, y, z, atom]) => {
      const depth = z * cosine - x * sine;
      const tiltedY = y * 0.94 - depth * 0.34;
      const tiltedZ = y * 0.34 + depth * 0.94;
      const perspective = 1 + tiltedZ * 0.055;
      return {
        x: canvas.width / 2 + (x * cosine + z * sine) * 54 * perspective,
        y: canvas.height / 2 + (tiltedY - 0.12) * 54 * perspective,
        depth: tiltedZ,
        radius: atom.radius * perspective,
        colors: atom.colors,
      };
    });

    const shapes = projected.map(atom => ({depth: atom.depth, draw: () => drawAtom(atom)}));
    for (const [from, to, count] of bonds) {
      const start = projected[from];
      const end = projected[to];
      shapes.push({
        depth: (start.depth + end.depth) / 2,
        draw: () => drawBond(start, end, count),
      });
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    shapes.sort((a, b) => a.depth - b.depth).forEach(shape => shape.draw());
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let angle = -0.29;
  let previousTime;
  let frame;

  function animate(time) {
    if (previousTime !== undefined) {
      angle += Math.min(time - previousTime, 50) * Math.PI / 3800;
    }
    previousTime = time;
    render(angle);
    frame = requestAnimationFrame(animate);
  }

  function setRotation(enabled) {
    cancelAnimationFrame(frame);
    previousTime = undefined;
    if (enabled) frame = requestAnimationFrame(animate);
  }

  render(angle);
  setRotation(!reducedMotion.matches);
  reducedMotion.addEventListener("change", event => setRotation(!event.matches));
})();
