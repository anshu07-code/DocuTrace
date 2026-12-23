"use client";

import { useEffect, useRef, useState } from "react";

export type ParticleBarDatum = {
  label: string;
  shortLabel?: string;
  value: number;
  tooltip?: string;
};

type Palette = {
  accent: [number, number, number];
  gold: [number, number, number];
  sage: [number, number, number];
  border: [number, number, number];
  foreground: [number, number, number];
  card: [number, number, number];
  isDark: boolean;
};

type ChartLayout = {
  padX: number;
  slot: number;
  count: number;
};

type LooseGrain = {
  x: number;
  y: number;
  radius: number;
  shade: number;
  phase: number;
};

type GrainLayer = {
  paths: Path2D[];
  counts: number[];
  loose: LooseGrain[];
};

const GRAIN_SHADE_COUNT = 7;

const DEFAULT_ACCENT: [number, number, number] = [189, 86, 49];
const DEFAULT_GOLD: [number, number, number] = [173, 129, 52];
const DEFAULT_SAGE: [number, number, number] = [39, 95, 80];
const DEFAULT_BORDER: [number, number, number] = [221, 214, 201];
const DEFAULT_FOREGROUND: [number, number, number] = [23, 25, 31];
const DEFAULT_CARD: [number, number, number] = [255, 253, 249];

function parseColor(
  input: string,
  fallback: [number, number, number]
): [number, number, number] {
  const value = input.trim();

  if (value.startsWith("#")) {
    const hex = value.slice(1);

    if (hex.length === 3) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      return [r, g, b].every(Number.isFinite) ? [r, g, b] : fallback;
    }

    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      return [r, g, b].every(Number.isFinite) ? [r, g, b] : fallback;
    }
  }

  const rgbMatch = value.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/
  );

  if (rgbMatch) {
    const parsed: [number, number, number] = [
      Math.round(Number(rgbMatch[1])),
      Math.round(Number(rgbMatch[2])),
      Math.round(Number(rgbMatch[3])),
    ];

    if (parsed.every(Number.isFinite)) {
      return parsed;
    }
  }

  return fallback;
}

function rgba(
  color: [number, number, number],
  alpha = 1
): string {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
}

function mixColor(
  first: [number, number, number],
  second: [number, number, number],
  amount: number
): [number, number, number] {
  return [
    Math.round(first[0] + (second[0] - first[0]) * amount),
    Math.round(first[1] + (second[1] - first[1]) * amount),
    Math.round(first[2] + (second[2] - first[2]) * amount),
  ];
}

function seeded(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(
    x + width,
    y + height,
    x + width - r,
    y + height
  );
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function readPalette(element: HTMLElement): Palette {
  const styles = getComputedStyle(element);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    accent: parseColor(read("--accent", "#bd5631"), DEFAULT_ACCENT),
    gold: parseColor(read("--gold", "#ad8134"), DEFAULT_GOLD),
    sage: parseColor(read("--sage", "#275f50"), DEFAULT_SAGE),
    border: parseColor(read("--border", "#ddd6c9"), DEFAULT_BORDER),
    foreground: parseColor(
      read("--foreground", "#17191f"),
      DEFAULT_FOREGROUND
    ),
    card: parseColor(read("--card", "#fffdf9"), DEFAULT_CARD),
    isDark: document.documentElement.classList.contains("dark"),
  };
}

export function ParticleBarChart({
  data,
  height = 232,
  tone = "accent",
  emptyLabel = "No activity to chart yet.",
  ariaLabel,
  formatValue = (value: number) => value.toLocaleString("en-US"),
  valueNoun = "requests",
}: {
  data: ParticleBarDatum[];
  height?: number;
  tone?: "accent" | "sage";
  emptyLabel?: string;
  ariaLabel?: string;
  formatValue?: (value: number) => string;
  valueNoun?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<ChartLayout>({
    padX: 16,
    slot: 1,
    count: Math.max(1, data.length),
  });
  const hoverRef = useRef<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(
    null
  );

  const normalized = data.map((entry) => ({
    ...entry,
    value: Number.isFinite(entry.value)
      ? Math.max(0, entry.value)
      : 0,
  }));
  const totalValue = normalized.reduce(
    (sum, entry) => sum + entry.value,
    0
  );

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;

    if (!wrapper || !canvas || normalized.length === 0) {
      return;
    }

    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    const entries = normalized;
    const maxValue = Math.max(1, ...entries.map((entry) => entry.value));
    let palette = readPalette(wrapper);
    let frame = 0;
    let visible = true;
    let disposed = false;
    let grainLayers: GrainLayer[] = [];
    let grainLayoutKey = "";
    const reduceQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );
    let reduceMotion = reduceQuery.matches;

    function buildGrainLayers(
      centers: number[],
      widths: number[],
      fillHeights: number[],
      plotBottom: number
    ): GrainLayer[] {
      const layers: GrainLayer[] = [];

      for (let index = 0; index < centers.length; index += 1) {
        const paths = Array.from(
          { length: GRAIN_SHADE_COUNT },
          () => new Path2D()
        );
        const counts = Array.from(
          { length: GRAIN_SHADE_COUNT },
          () => 0
        );
        const loose: LooseGrain[] = [];
        const barWidth = widths[index];
        const fillHeight = fillHeights[index];
        const center = centers[index];

        if (fillHeight > 0) {
          const left = center - barWidth / 2;
          const surfaceY = plotBottom - fillHeight;
          const spacingX = 2.15;
          const spacingY = 2.2;
          const columns = Math.max(3, Math.round(barWidth / spacingX));
          const columnWidth = barWidth / columns;
          let row = 0;

          for (
            let y = plotBottom - 0.85;
            y >= surfaceY - 2.1;
            y -= spacingY, row += 1
          ) {
            for (let column = 0; column < columns; column += 1) {
              const seedBase =
                index * 1733 + row * 97 + column * 13.7 + 5;
              const stagger =
                row % 2 === 0 ? 0 : columnWidth * 0.44;
              let gx =
                left +
                (column + 0.5) * columnWidth +
                stagger +
                (seeded(seedBase) - 0.5) * 1.05;

              if (gx > left + barWidth - 0.35) {
                gx -= columnWidth * 0.92;
              }

              gx = Math.max(
                left + 0.35,
                Math.min(left + barWidth - 0.35, gx)
              );

              const edgeOffset =
                (seeded(index * 97 + column * 5.1 + 21) - 0.5) *
                3.2;
              const gy =
                y + (seeded(seedBase + 31) - 0.5) * 0.85;

              if (gy < surfaceY + edgeOffset) {
                continue;
              }

              const radius =
                0.78 + seeded(seedBase + 7) * 0.64;
              const depth = Math.max(
                0,
                Math.min(
                  1,
                  (gy - surfaceY) / Math.max(1, fillHeight)
                )
              );
              const toneValue =
                (1 - depth) * 4.1 + seeded(seedBase + 19) * 2.5;
              let shade = Math.round(
                toneValue +
                  (seeded(seedBase + 43) - 0.5) * 1.35
              );

              if (seeded(seedBase + 59) > 0.9) {
                shade = GRAIN_SHADE_COUNT - 1;
              }

              shade = Math.max(
                0,
                Math.min(GRAIN_SHADE_COUNT - 1, shade)
              );

              const path = paths[shade];
              path.moveTo(gx + radius, gy);
              path.arc(gx, gy, radius, 0, Math.PI * 2);
              counts[shade] += 1;
            }
          }

          // A handful of loose grains sit on the sand surface and
          // gently settle / shimmer while the pour keeps running.
          const looseCount = Math.max(
            7,
            Math.round(barWidth * 0.5)
          );

          for (let crumb = 0; crumb < looseCount; crumb += 1) {
            const seed = index * 61 + crumb * 9.3 + 3;
            loose.push({
              x:
                left +
                0.8 +
                seeded(seed) * Math.max(0.1, barWidth - 1.6),
              y:
                surfaceY -
                0.25 +
                (seeded(seed + 11) - 0.5) * 2.3,
              radius: 0.62 + seeded(seed + 23) * 0.62,
              shade:
                GRAIN_SHADE_COUNT -
                3 +
                Math.floor(seeded(seed + 37) * 3),
              phase: seeded(seed + 51) * Math.PI * 2,
            });
          }
        }

        layers.push({ paths, counts, loose });
      }

      return layers;
    }

    function draw(now: number) {
      if (!canvas || !context || !wrapper || disposed) {
        return;
      }

      const cssWidth = Math.max(1, wrapper.clientWidth);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelWidth = Math.round(cssWidth * dpr);
      const pixelHeight = Math.round(height * dpr);

      if (
        canvas.width !== pixelWidth ||
        canvas.height !== pixelHeight
      ) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${height}px`;
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, cssWidth, height);

      const count = entries.length;
      const padX = Math.max(12, Math.min(20, cssWidth * 0.024));
      const plotWidth = Math.max(1, cssWidth - padX * 2);
      const slot = plotWidth / count;
      const channelY = 12;
      const tubeTop = 31;
      const plotBottom = height - 8;
      const available = Math.max(1, plotBottom - tubeTop);
      const time = reduceMotion ? 0.35 : now / 1000;
      const sandBase =
        tone === "sage" ? palette.sage : palette.accent;
      const sandTopColor =
        tone === "sage"
          ? mixColor(palette.sage, palette.gold, 0.28)
          : mixColor(palette.accent, palette.gold, 0.42);
      const sandBottomColor =
        tone === "sage"
          ? mixColor(palette.sage, palette.foreground, 0.28)
          : mixColor(palette.accent, palette.foreground, 0.18);
      const grainShades: Array<[number, number, number]> = [
        mixColor(sandBottomColor, palette.foreground, 0.36),
        sandBottomColor,
        mixColor(sandBottomColor, sandBase, 0.58),
        sandBase,
        mixColor(sandBase, sandTopColor, 0.62),
        sandTopColor,
        mixColor(sandTopColor, [255, 246, 226], 0.46),
      ];

      layoutRef.current = { padX, slot, count };

      // Faint horizontal guides behind the glass tubes.
      context.save();
      context.lineWidth = 1;

      for (let step = 0; step <= 4; step += 1) {
        const y =
          plotBottom - (step / 4) * available;
        context.beginPath();
        context.setLineDash(step === 0 ? [] : [3, 6]);
        context.strokeStyle = rgba(
          palette.border,
          step === 0 ? 0.75 : 0.42
        );
        context.moveTo(padX, y + 0.5);
        context.lineTo(cssWidth - padX, y + 0.5);
        context.stroke();
      }

      context.restore();

      const centers: number[] = [];
      const widths: number[] = [];
      const fillHeights: number[] = [];

      for (let index = 0; index < count; index += 1) {
        const entry = entries[index];
        const center = padX + slot * (index + 0.5);
        const barWidth = Math.max(
          4,
          Math.min(29, slot * (count > 20 ? 0.52 : 0.58))
        );
        const fillHeight =
          entry.value > 0
            ? Math.max(5, (entry.value / maxValue) * available)
            : 0;

        centers.push(center);
        widths.push(barWidth);
        fillHeights.push(fillHeight);
      }

      const nextGrainKey = `${cssWidth}|${height}|${fillHeights
        .map((value) => value.toFixed(1))
        .join(",")}`;

      if (nextGrainKey !== grainLayoutKey) {
        grainLayoutKey = nextGrainKey;
        grainLayers = buildGrainLayers(
          centers,
          widths,
          fillHeights,
          plotBottom
        );
      }

      // Glass tubes and settled sand.
      for (let index = 0; index < count; index += 1) {
        const center = centers[index];
        const barWidth = widths[index];
        const fillHeight = fillHeights[index];
        const left = center - barWidth / 2;
        const tubeHeight = plotBottom - tubeTop;
        const isHovered = hoverRef.current === index;

        context.save();

        if (isHovered) {
          context.shadowColor = rgba(sandBase, 0.42);
          context.shadowBlur = 20;
        }

        roundedRectPath(
          context,
          left,
          tubeTop,
          barWidth,
          tubeHeight,
          barWidth / 2
        );
        context.fillStyle = rgba(palette.card, palette.isDark ? 0.34 : 0.56);
        context.fill();
        context.restore();

        // Clip to the glass tube so sand and speckles stay contained.
        context.save();
        roundedRectPath(
          context,
          left + 0.8,
          tubeTop + 0.8,
          barWidth - 1.6,
          tubeHeight - 1.6,
          (barWidth - 1.6) / 2
        );
        context.clip();

        if (fillHeight > 0) {
          const surfaceY = plotBottom - fillHeight;
          const layer = grainLayers[index];

          // Soft depth tint behind the grains so sparse gaps read as
          // shaded sand rather than a flat solid gradient.
          const backing = context.createLinearGradient(
            0,
            surfaceY,
            0,
            plotBottom
          );
          backing.addColorStop(0, rgba(sandTopColor, 0.2));
          backing.addColorStop(1, rgba(sandBottomColor, 0.34));

          context.beginPath();
          context.moveTo(left, plotBottom + 1);

          for (
            let x = left;
            x <= left + barWidth + 1;
            x += 1.5
          ) {
            const wave =
              (seeded(
                index * 53 + Math.round((x - left) * 3.1)
              ) -
                0.5) *
              Math.min(2.8, barWidth * 0.11);
            context.lineTo(x, surfaceY + wave);
          }

          context.lineTo(left + barWidth, plotBottom + 1);
          context.closePath();
          context.fillStyle = backing;
          context.fill();

          // The bar itself is thousands of individual sand grains
          // packed into the glass tube, batched by shade for speed.
          if (layer) {
            for (
              let shade = 0;
              shade < GRAIN_SHADE_COUNT;
              shade += 1
            ) {
              if (layer.counts[shade] === 0) {
                continue;
              }

              context.fillStyle = rgba(
                grainShades[shade],
                palette.isDark ? 0.96 : 0.94
              );
              context.fill(layer.paths[shade]);
            }

            for (const grain of layer.loose) {
              const drift = reduceMotion
                ? 0
                : Math.sin(time * 1.25 + grain.phase) * 0.38;
              const settle = reduceMotion
                ? 0
                : Math.abs(Math.sin(time * 1.65 + grain.phase * 0.7)) *
                  0.62;
              const gx = grain.x + drift;
              const gy = grain.y - settle;

              context.beginPath();
              context.arc(gx, gy, grain.radius, 0, Math.PI * 2);
              context.fillStyle = rgba(
                grainShades[grain.shade],
                0.96
              );
              context.fill();
            }
          }
        }

        context.restore();

        // Glass outline and reflection.
        context.save();
        roundedRectPath(
          context,
          left,
          tubeTop,
          barWidth,
          tubeHeight,
          barWidth / 2
        );
        context.strokeStyle = rgba(
          isHovered ? sandBase : palette.border,
          isHovered ? 0.9 : 0.95
        );
        context.lineWidth = isHovered ? 1.6 : 1.15;
        context.stroke();

        if (barWidth >= 7) {
          context.beginPath();
          context.moveTo(left + barWidth * 0.3, tubeTop + 7);
          context.lineTo(
            left + barWidth * 0.3,
            plotBottom - 8
          );
          context.strokeStyle = rgba(
            [255, 255, 255],
            palette.isDark ? 0.13 : 0.54
          );
          context.lineWidth = Math.min(1.5, barWidth * 0.12);
          context.lineCap = "round";
          context.stroke();
        }

        context.restore();
      }

      // Overhead glass channel carrying sand between the tubes.
      const firstCenter = centers[0] ?? padX;
      const lastCenter = centers[count - 1] ?? cssWidth - padX;
      const channelStart = firstCenter - Math.max(8, widths[0] * 0.55);
      const channelEnd = lastCenter + Math.max(8, widths[count - 1] * 0.55);
      const channelHeight = 7;

      context.save();
      roundedRectPath(
        context,
        channelStart,
        channelY - channelHeight / 2,
        channelEnd - channelStart,
        channelHeight,
        channelHeight / 2
      );
      context.fillStyle = rgba(
        palette.card,
        palette.isDark ? 0.6 : 0.82
      );
      context.fill();
      context.strokeStyle = rgba(palette.border, 0.9);
      context.lineWidth = 1;
      context.stroke();
      context.clip();

      if (totalValue > 0) {
        context.beginPath();
        context.moveTo(channelStart, channelY + 1.8);
        context.lineTo(channelEnd, channelY + 1.8);
        context.strokeStyle = rgba(sandBase, 0.28);
        context.lineWidth = 2;
        context.stroke();

        const flowCount = Math.max(38, count * 10);
        const flowColors = [
          sandBottomColor,
          sandBase,
          sandTopColor,
          palette.gold,
        ];

        for (let flow = 0; flow < flowCount; flow += 1) {
          const progress =
            (time * 0.055 + seeded(flow * 1.9 + count)) % 1;
          const fx =
            channelStart + progress * (channelEnd - channelStart);
          const fy =
            channelY +
            (seeded(flow * 3.7 + 2) - 0.5) * (channelHeight - 2);
          const radius = 0.65 + seeded(flow + 8) * 0.75;
          const flowColor =
            flow % 5 === 0
              ? palette.gold
              : flowColors[
                  Math.floor(seeded(flow * 7.1 + 3) * 3.999)
                ];

          context.beginPath();
          context.arc(fx, fy, radius, 0, Math.PI * 2);
          context.fillStyle = rgba(
            flowColor,
            0.68 + seeded(flow * 2.3 + 4) * 0.26
          );
          context.fill();
        }
      }

      context.restore();

      // Animated sand streams dropping from the channel into each tube.
      for (let index = 0; index < count; index += 1) {
        const fillHeight = fillHeights[index];

        if (fillHeight <= 0) {
          continue;
        }

        const center = centers[index];
        const barWidth = widths[index];
        const sandSurface = plotBottom - fillHeight;
        const streamTop = channelY + channelHeight / 2;
        const streamSpan = Math.max(0, sandSurface - streamTop);
        const particleCount = Math.max(
          14,
          Math.min(46, Math.round(streamSpan / 3.6))
        );
        const spread = Math.min(barWidth * 0.36, 9);

        context.save();
        context.beginPath();
        context.moveTo(center, streamTop);
        context.lineTo(center, sandSurface);
        const streamGradient = context.createLinearGradient(
          0,
          streamTop,
          0,
          sandSurface
        );
        streamGradient.addColorStop(0, rgba(sandBase, 0.24));
        streamGradient.addColorStop(0.75, rgba(sandBase, 0.08));
        streamGradient.addColorStop(1, rgba(sandBase, 0.02));
        context.strokeStyle = streamGradient;
        context.lineWidth = Math.max(1, Math.min(2.4, barWidth * 0.1));
        context.lineCap = "round";
        context.stroke();

        for (
          let particle = 0;
          particle < particleCount;
          particle += 1
        ) {
          const seed = index * 131 + particle * 5.3 + 11;
          const phase = seeded(seed);
          const fall = (time * 0.36 + phase) % 1;
          const py = streamTop + fall * streamSpan;
          const drift = (seeded(seed + 42.1) - 0.5) * spread;
          const px =
            center +
            drift * (0.28 + fall * 0.72) +
            Math.sin(time * 2.2 + particle + index) * 0.75;
          const radius = 0.72 + seeded(seed + 17.4) * 0.82;
          const grainColor =
            seeded(seed + 9.2) > 0.78
              ? grainShades[6]
              : seeded(seed + 13.7) > 0.46
                ? grainShades[5]
                : grainShades[4];

          context.beginPath();
          context.arc(px, py, radius, 0, Math.PI * 2);
          context.fillStyle = rgba(
            grainColor,
            0.92 - fall * 0.16
          );
          context.fill();
        }

        context.restore();
      }
    }

    function loop(now: number) {
      if (disposed) {
        return;
      }

      draw(now);
      frame = window.requestAnimationFrame(loop);
    }

    function start() {
      window.cancelAnimationFrame(frame);

      if (reduceMotion || !visible) {
        draw(reduceMotion ? 0 : performance.now());
        return;
      }

      frame = window.requestAnimationFrame(loop);
    }

    const resizeObserver = new ResizeObserver(() => {
      start();
    });

    resizeObserver.observe(wrapper);

    const themeObserver = new MutationObserver(() => {
      palette = readPalette(wrapper);
      start();
    });

    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });

    const intersectionObserver = new IntersectionObserver(
      (observerEntries) => {
        visible = observerEntries[0]?.isIntersecting ?? true;

        if (visible) {
          start();
        } else {
          window.cancelAnimationFrame(frame);
        }
      },
      { threshold: 0.05 }
    );

    intersectionObserver.observe(wrapper);

    const handleReducedMotion = () => {
      reduceMotion = reduceQuery.matches;
      start();
    };

    reduceQuery.addEventListener("change", handleReducedMotion);
    start();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      intersectionObserver.disconnect();
      reduceQuery.removeEventListener(
        "change",
        handleReducedMotion
      );
    };
    // normalized is derived from data; data identity is the real input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, height, tone]);

  if (data.length === 0) {
    return (
      <div
        data-particle-chart
        data-particle-chart-empty="true"
        className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/40 px-5 py-8 text-center"
      >
        <span className="flex items-end gap-1.5" aria-hidden="true">
          {[18, 28, 14, 34, 22].map((barHeight, index) => (
            <span
              key={index}
              className="w-2.5 rounded-full border border-border bg-muted/70"
              style={{ height: barHeight }}
            />
          ))}
        </span>
        <p className="mt-4 text-sm text-muted-foreground">
          {emptyLabel}
        </p>
      </div>
    );
  }

  const hovered =
    hoverIndex !== null && hoverIndex < normalized.length
      ? normalized[hoverIndex]
      : null;
  const activeIndex = hoverIndex;
  const labelEvery = Math.max(1, Math.ceil(normalized.length / 7));
  const tooltipLeft = activeIndex
    ? Math.min(
        86,
        Math.max(
          14,
          ((activeIndex + 0.5) / normalized.length) * 100
        )
      )
    : 50;

  return (
    <div data-particle-chart data-particle-chart-tone={tone}>
      <div
        ref={wrapperRef}
        role="img"
        aria-label={
          ariaLabel ??
          `Bar chart with ${normalized.length} bars showing ${valueNoun} over time`
        }
        className="relative w-full"
        style={{ height }}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="block h-full w-full cursor-crosshair touch-pan-y select-none"
          onPointerMove={(event) => {
            const canvas = canvasRef.current;

            if (!canvas) {
              return;
            }

            const rect = canvas.getBoundingClientRect();
            const layout = layoutRef.current;
            const x = event.clientX - rect.left;
            const index = Math.floor(
              (x - layout.padX) / Math.max(0.001, layout.slot)
            );

            if (index >= 0 && index < layout.count) {
              hoverRef.current = index;
              setHoverIndex(index);
            } else {
              hoverRef.current = null;
              setHoverIndex(null);
            }
          }}
          onPointerLeave={() => {
            hoverRef.current = null;
            setHoverIndex(null);
          }}
        />

        {hovered ? (
          <div
            data-particle-chart-tooltip
            aria-hidden="true"
            className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-xl border border-border bg-card/95 px-3 py-2 text-left shadow-[var(--shadow-card)] backdrop-blur-md"
            style={{ left: `${tooltipLeft}%` }}
          >
            <p className="whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {hovered.label}
            </p>
            <p className="mt-0.5 whitespace-nowrap text-xs font-semibold text-foreground">
              {formatValue(hovered.value)}{" "}
              <span className="font-normal text-muted-foreground">
                {valueNoun}
              </span>
            </p>
            {hovered.tooltip ? (
              <p className="mt-0.5 max-w-44 text-[11px] leading-4 text-muted-foreground">
                {hovered.tooltip}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        className="mt-1.5 flex w-full items-start px-[12px] sm:px-[16px]"
        aria-hidden="true"
      >
        {normalized.map((entry, index) => {
          const show =
            index === 0 ||
            index === normalized.length - 1 ||
            index % labelEvery === 0;

          return (
            <span
              key={`${entry.label}-${index}`}
              className={`min-w-0 flex-1 truncate text-center font-mono text-[9px] leading-4 tracking-[-0.02em] transition-colors ${
                hoverIndex === index
                  ? "text-accent"
                  : "text-muted-foreground/80"
              }`}
            >
              {show
                ? (entry.shortLabel ?? entry.label)
                : "\u00a0"}
            </span>
          );
        })}
      </div>

      <ul className="sr-only">
        {normalized.map((entry, index) => (
          <li key={`${entry.label}-sr-${index}`}>
            {entry.label}: {formatValue(entry.value)} {valueNoun}
            {entry.tooltip ? ` (${entry.tooltip})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
