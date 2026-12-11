(() => {
  const display = document.querySelector(".recap-demo canvas");
  const context = display.getContext("2d");
  if (!context) return;

  function frames(first, last, duration) {
    return Array.from({ length: last - first + 1 }, (_, index) => [first + index, duration]);
  }

  const timeline = [
    [2, 750],
    ...frames(3, 12, 180),
    [12, 300], [13, 160], [12, 3000],
    ...frames(14, 21, 60),
    [22, 350],
    ...frames(23, 29, 95),
    [30, 300], [31, 160],
    ...frames(32, 51, 150),
    [30, 1000],
    ...frames(14, 21, 60).reverse(),
  ];
  const sheet = new Image();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const size = display.width;
  let inView = false;
  let index = 0;
  let timer;

  function paint(frame) {
    const x = frame % 8 * size;
    const y = Math.floor(frame / 8) * size;
    context.drawImage(sheet, x, y, size, size, 0, 0, size, size);
  }

  function showFrame() {
    const [frame, duration] = timeline[index];
    paint(frame);
    timer = setTimeout(() => {
      index = (index + 1) % timeline.length;
      showFrame();
    }, duration);
  }

  function updatePlayback() {
    clearTimeout(timer);
    if (reducedMotion.matches) {
      paint(12);
    } else if (inView) {
      showFrame();
    }
  }

  sheet.onload = () => {
    paint(12);
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        updatePlayback();
      });
      observer.observe(display);
    } else {
      inView = true;
      updatePlayback();
    }
    reducedMotion.addEventListener("change", updatePlayback);
  };
  sheet.src = "/home/fox2-morning-recap.png?v=7";
})();
