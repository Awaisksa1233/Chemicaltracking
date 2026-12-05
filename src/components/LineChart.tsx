import {
  CategoryScale, Chart, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip,
} from "chart.js";
import { useEffect, useRef } from "react";
import { useStore } from "../store";

Chart.register(CategoryScale, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip);

interface Props {
  labels: (string | number)[];
  values: number[];
  max?: number;
  /** Indexes to mark with a dashed vertical line. */
  marks?: number[];
  label: string;
}

export function LineChart({ labels, values, max, marks = [], label }: Props) {
  const { lang, dark } = useStore();
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify([labels, values, max, marks]);

  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(`--rw-${name}`).trim();
    const rtl = lang === "ar";
    const axis = { ticks: { color: color("muted") }, grid: { color: color("border") } };

    const chart = new Chart(ref.current!, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label,
          data: values,
          borderColor: color("text"),
          backgroundColor: "rgba(201, 30, 47, 0.14)",
          borderWidth: 3,
          pointRadius: 5,
          pointBackgroundColor: "#C91E2F",
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        // Room for the end labels, which are otherwise clipped on a reversed axis.
        layout: { padding: { left: rtl ? 24 : 12, right: 12 } },
        scales: {
          y: { ...axis, position: rtl ? "right" : "left", beginAtZero: true, max },
          x: { ...axis, reverse: rtl },
        },
      },
      plugins: [{
        id: "marks",
        afterDatasetsDraw({ ctx, chartArea, scales }) {
          ctx.save();
          ctx.strokeStyle = "#C91E2F";
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          for (const i of marks) {
            const x = scales.x.getPixelForValue(i);
            ctx.beginPath();
            ctx.moveTo(x, chartArea.top);
            ctx.lineTo(x, chartArea.bottom);
            ctx.stroke();
          }
          ctx.restore();
        },
      }],
    });
    return () => chart.destroy();
    // `key` stands in for the array props, which are new objects on every render.
  }, [key, label, lang, dark]);

  return (
    <div className="relative h-64">
      <canvas ref={ref} role="img" aria-label={label} />
    </div>
  );
}
