(() => {
  const start = document.querySelector("#demo-start");
  const controls = document.querySelector(".device-demo-controls");
  const back = document.querySelector("#demo-back");
  const next = document.querySelector("#demo-next");
  const nextLabel = next.querySelector(".demo-next-label");
  const nextArrow = next.querySelector('[aria-hidden="true"]');
  const reset = document.querySelector("#demo-reset");
  const display = document.querySelector(".device-demo-screen");
  const description = document.querySelector(".device-demo-description");
  const caption = description.querySelector(".device-demo-caption");
  const heading = caption.querySelector("h2");
  const details = caption.querySelector("p");
  const summary = caption.querySelector(".device-demo-summary");
  const context = display.getContext("2d");
  if (!context) return;

  const stages = [
    { frame: 0 },
    {
      frame: 85,
      heading: "Menu",
      details: "Use the small orange button to move through the menu. Use the large round button to select the highlighted option. With Measure highlighted, press the round button to start.",
    },
    {
      frame: 1, count: 41, interval: 160, finalHold: 340, spinner: true,
      heading: "Warm-up",
      details: "Breathe normally through the countdown while FOX2 warms up.",
    },
    {
      frame: 42, count: 16, interval: 100,
      heading: "Blow",
      details: "Take a deep breath, then blow steadily through the mouthpiece, like blowing out birthday candles. Keep blowing until FOX2 buzzes or you run out of air.",
    },
    {
      frame: 58, count: 7, interval: 360, finalHold: 700,
      heading: "Now — Your Zone",
      details: "Your Zone shows how your body is using fat for energy right now. Higher numbers mean more fat use. Getting above Zone 3 usually indicates higher-than-average use of fat for energy. Zone 5 is a good target for metabolic change.",
    },
    {
      frame: 65, count: 19, interval: 85, finalHold: 1300, slide: true, flash: 86,
      heading: "Today — Your Daily Graph",
      details: "See when your readings rise and fall throughout the day. A higher morning reading might prompt you to look back at the evening before. A higher evening reading might prompt you to look back at breakfast or an afternoon workout. Over several days, you can see which patterns repeat.",
      summary: "Your readings build your daily total, a single number that represents your fat use over the entire day.",
    },
    {
      frame: 87, count: 9, interval: 95, finalHold: 300, flash: 96, once: true,
      heading: "5 Day — Your daily totals",
      details: "Compare your daily totals over the past five days to see which days were higher or lower. Daily totals greater than 100 are a good target for consistent metabolic change.",
    },
  ];

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const size = display.width;
  const framesPerRow = 8;
  const sheet = new Image();
  let active = 0;
  let animation;

  function paint(frame, left = 0) {
    const x = (frame % framesPerRow) * size;
    const y = Math.floor(frame / framesPerRow) * size;
    context.drawImage(sheet, x, y, size, size, left, 0, size, size);
  }

  function lastFrame(stage) {
    return stage.frame + (stage.count ?? 1) - 1;
  }

  function showStage(stage) {
    display.hidden = false;
    if (!stage.count) {
      paint(stage.frame);
      return;
    }

    // A tap starts the walkthrough. Reduce motion by slowing the example and
    // omitting the slide, while still showing the reading and score changes.
    const pace = reducedMotion.matches ? 1.3 : 1;
    const interval = stage.interval * pace;
    const flashStart = (stage.count - 1) * interval + 300;
    const flashEnd = flashStart + 160;
    const duration = (stage.flash === undefined ? stage.count * interval : flashEnd) + (stage.finalHold ?? 0);
    let startedAt;
    let shown = stage.frame;
    paint(shown);
    function draw(time) {
      startedAt ??= time;
      const sinceStart = time - startedAt;
      const elapsed = stage.once ? Math.min(sinceStart, duration) : sinceStart % duration;
      const flashing = stage.flash !== undefined && elapsed >= flashStart && elapsed < flashEnd;
      const next = flashing ? stage.flash : Math.min(lastFrame(stage), stage.frame + Math.floor(elapsed / interval));
      if (next !== shown || stage.spinner) {
        paint(next);
        shown = next;
      }
      if (stage.spinner) {
        const angle = (sinceStart % (1650 * pace)) / (1650 * pace) * Math.PI * 2;
        context.beginPath();
        context.lineWidth = 10;
        context.lineCap = "round";
        context.strokeStyle = "#279dff";
        context.arc(64, 64, 47, angle, angle + Math.PI);
        context.stroke();
      }
      if (!stage.once || elapsed < duration) animation = requestAnimationFrame(draw);
    }
    animation = requestAnimationFrame(draw);
  }

  function slideToToday(previous, following) {
    let startedAt;
    function draw(time) {
      startedAt ??= time;
      const progress = Math.min((time - startedAt) / 340, 1);
      const distance = Math.round(size * (1 - Math.cos(progress * Math.PI)) / 2);
      paint(lastFrame(previous), -distance);
      paint(following.frame, size - distance);
      if (progress < 1) animation = requestAnimationFrame(draw);
      else showStage(following);
    }
    animation = requestAnimationFrame(draw);
  }

  function navigate(index) {
    cancelAnimationFrame(animation);
    const previous = stages[active];
    const previousIndex = active;
    const focus = document.activeElement;
    active = index;
    const stage = stages[active];
    const inWalkthrough = active !== 0;
    const atEnd = active === stages.length - 1;
    start.hidden = inWalkthrough;
    controls.hidden = !inWalkthrough;
    nextLabel.textContent = atEnd ? "Done" : "Next";
    nextArrow.hidden = atEnd;
    description.classList.toggle("is-active", inWalkthrough);
    heading.textContent = stage.heading || "";
    details.textContent = stage.details || "";
    summary.textContent = stage.summary || "";
    summary.hidden = !stage.summary;

    if (stage.slide && index > previousIndex && !reducedMotion.matches) {
      slideToToday(previous, stage);
    } else {
      showStage(stage);
    }

    if (focus === start && inWalkthrough) next.focus();
    else if (!inWalkthrough && controls.contains(focus)) start.focus();
  }

  sheet.onload = () => {
    showStage(stages[0]);
    start.disabled = false;
  };
  sheet.src = "/home/measurement-demo.png?v=17";

  reducedMotion.addEventListener("change", () => {
    if (start.disabled) return;
    cancelAnimationFrame(animation);
    showStage(stages[active]);
  });

  start.addEventListener("click", () => navigate(1));
  back.addEventListener("click", () => navigate(active - 1));
  next.addEventListener("click", () => navigate((active + 1) % stages.length));
  reset.addEventListener("click", () => navigate(0));
})();
