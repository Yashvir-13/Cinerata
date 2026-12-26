"use client";

import * as React from "react";
import { BeforeAfterSlider } from "@/components/before-after-slider";
import { cn } from "@/lib/utils";
import type { GuideSlug } from "@/data/guide-topics";

/* 01 — DIRECTING: Interactive 180° Eyeline Axis & Blocking Diagram */
export function DirectingDiagram() {
  const [crossed, setCrossed] = React.useState(false);

  return (
    <div className="border border-hairline bg-mat p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Diagram · 180° Eyeline Axis
        </span>
        <div className="flex border border-hairline bg-bg divide-x divide-hairline">
          <button
            type="button"
            aria-pressed={!crossed}
            onClick={() => setCrossed(false)}
            className={cn(
              "px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer",
              !crossed ? "bg-ink text-bg" : "text-muted hover:text-ink"
            )}
          >
            Valid Side
          </button>
          <button
            type="button"
            aria-pressed={crossed}
            onClick={() => setCrossed(true)}
            className={cn(
              "px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer",
              crossed ? "bg-accent text-on-accent" : "text-muted hover:text-ink"
            )}
          >
            Crossed Line
          </button>
        </div>
      </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="border border-hairline bg-surface-bright p-4 lg:col-span-7">
            <svg
              viewBox="0 0 560 302"
              className="h-auto w-full"
              role="img"
              aria-label={
                crossed
                  ? "180 degree rule violated: Camera B crossed over the eyeline axis"
                  : "180 degree rule followed: both cameras stay on the same side of the eyeline axis"
              }
            >
              <path
                d="M 80 140 A 200 115 0 0 0 480 140"
                fill="none"
                stroke="var(--outline-strong)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <text
                x="280"
                y="286"
                textAnchor="middle"
                fill="var(--muted)"
                fontFamily="var(--font-jetbrains-mono), monospace"
                fontSize="11"
              >
                {crossed
                  ? "SCREEN DIRECTION FLIPS: A & B NOW LOOK THE SAME WAY"
                  : "SAFE HALF-CIRCLE: A ALWAYS LOOKS RIGHT, B ALWAYS LOOKS LEFT"}
              </text>
              <line
                x1="40"
                y1="140"
                x2="520"
                y2="140"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeDasharray="6 5"
              />
              <text
                x="280"
                y="128"
                textAnchor="middle"
                fill="var(--accent)"
                fontFamily="var(--font-jetbrains-mono), monospace"
                fontSize="11"
              >
                180° ACTION AXIS
              </text>
              <circle cx="150" cy="140" r="20" fill="var(--ink)" />
              <text
                x="150"
                y="144"
                textAnchor="middle"
                fill="var(--bg)"
                fontFamily="var(--font-jetbrains-mono), monospace"
                fontSize="12"
              >
                A
              </text>
              <circle cx="410" cy="140" r="20" fill="var(--ink)" />
              <text
                x="410"
                y="144"
                textAnchor="middle"
                fill="var(--bg)"
                fontFamily="var(--font-jetbrains-mono), monospace"
                fontSize="12"
              >
                B
              </text>
              <g transform="translate(160, 215)">
                <rect
                  x="-20"
                  y="-12"
                  width="40"
                  height="24"
                  fill="var(--bg)"
                  stroke="var(--ink)"
                  strokeWidth="1.75"
                />
                <text
                  x="0"
                  y="32"
                  textAnchor="middle"
                  fill="var(--ink)"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                  fontSize="11"
                >
                  CAM 1
                </text>
              </g>
              <line
                x1="160"
                y1="203"
                x2="395"
                y2="152"
                stroke="var(--muted)"
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
              <g
                style={{
                  transform: crossed ? "translate(390px, 54px)" : "translate(400px, 215px)",
                  transition: "transform 280ms cubic-bezier(0.2, 0, 0, 1)",
                }}
              >
                <rect
                  x="-20"
                  y="-12"
                  width="40"
                  height="24"
                  fill={crossed ? "var(--accent-tint)" : "var(--bg)"}
                  stroke={crossed ? "var(--accent)" : "var(--ink)"}
                  strokeWidth="1.75"
                />
                <text
                  x="0"
                  y={crossed ? -20 : 32}
                  textAnchor="middle"
                  fill={crossed ? "var(--accent)" : "var(--ink)"}
                  fontFamily="var(--font-jetbrains-mono), monospace"
                  fontSize="11"
                >
                  {crossed ? "CAM 2 (CROSSED)" : "CAM 2"}
                </text>
              </g>
              <line
                x1={crossed ? 390 : 400}
                y1={crossed ? 66 : 203}
                x2="165"
                y2={crossed ? 128 : 152}
                stroke={crossed ? "var(--accent)" : "var(--muted)"}
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
            </svg>
          </div>

          <figure className="flex flex-col justify-between border border-hairline bg-surface-bright p-3 lg:col-span-5">
            <div className="aspect-[16/9] w-full overflow-hidden bg-surface-high">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/open-movies/tears_of_steel_02.jpg"
                alt="Bridge two-shot showing eyeline axis in Tears of Steel (2012)"
                className="block h-full w-full object-cover"
              />
            </div>
            <figcaption className="mt-3 space-y-1">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                Tears of Steel (2012) · CC BY 3.0 Blender Foundation
              </div>
              <p className="text-xs leading-relaxed text-muted">
                Keeping the bridge railing parallel to the eyeline axis lets viewers read left-to-right tension instantly.
              </p>
            </figcaption>
          </figure>
        </div>

      <p className="mt-4 text-sm leading-relaxed text-muted">
        {crossed
          ? "Crossing the axis reverses screen geography. When cutting from Cam 1 to Cam 2, both characters appear to face the same edge of the screen."
          : "With both cameras on the same side, Character A always faces right and Character B faces left, so every reverse cut reads effortlessly."}
      </p>
    </div>
  );
}

/* 02 — CAMERA: 3-Frame Shot Size Strip + Interactive Focal Length FOV */
const LENSES = [
  {
    mm: 24,
    label: "WIDE",
    angle: 74,
    coverage: "15 ft wide at 10 ft",
    note: "Shows room layout and exaggerates movement toward the lens.",
    crop: 100,
    still: "/images/open-movies/tears_of_steel_01.jpg",
    alt: "Wide establishing shot from Tears of Steel (2012)",
    credit: "Tears of Steel (2012) · CC BY 3.0",
  },
  {
    mm: 50,
    label: "MEDIUM",
    angle: 40,
    coverage: "7.2 ft wide at 10 ft",
    note: "Neutral perspective close to everyday human attention.",
    crop: 62,
    still: "/images/open-movies/tears_of_steel_02.jpg",
    alt: "Medium two-shot on a bridge from Tears of Steel (2012)",
    credit: "Tears of Steel (2012) · CC BY 3.0",
  },
  {
    mm: 85,
    label: "CLOSE-UP",
    angle: 24,
    coverage: "4.2 ft wide at 10 ft",
    note: "Isolates expressions and brings background details closer.",
    crop: 38,
    still: "/images/open-movies/tears_of_steel_03.jpg",
    alt: "Close-up frame from Tears of Steel (2012)",
    credit: "Tears of Steel (2012) · CC BY 3.0",
  },
];

export function CameraDiagram() {
  const [selectedIdx, setSelectedIdx] = React.useState(0);
  const lens = LENSES[selectedIdx];
  const halfSpread = lens.angle * 1.9;

  return (
    <div className="space-y-6">
      {/* 3-Frame shot size strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {LENSES.map((item, idx) => {
          const active = idx === selectedIdx;
          return (
            <button
              key={item.mm}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedIdx(idx)}
              className={cn(
                "border p-3 text-left transition-colors cursor-pointer",
                active
                  ? "border-accent bg-surface-bright"
                  : "border-hairline bg-mat hover:border-ink"
              )}
            >
              <div className="mb-3 aspect-[16/9] w-full overflow-hidden border border-hairline bg-surface-high">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.still}
                  alt={item.alt}
                  className="block h-full w-full object-cover"
                />
              </div>
              <div className="flex justify-between font-mono text-xs text-ink tabular-nums">
                <span>{item.label}</span>
                <span className={active ? "text-accent" : "text-muted"}>{item.mm}MM</span>
              </div>
              <div className="mt-2 h-1.5 w-full bg-hairline">
                <div
                  className={cn("h-full", active ? "bg-accent" : "bg-ink")}
                  style={{ width: `${item.crop}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive FOV Cone */}
      <div className="border border-hairline bg-mat p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
          <span>Field of View · {lens.mm}MM ({lens.angle}°)</span>
          <span>{lens.coverage}</span>
        </div>
        <div className="border border-hairline bg-surface-bright p-4">
          <svg
            viewBox="0 0 560 220"
            className="h-auto w-full"
            role="img"
            aria-label={`Horizontal field of view for a ${lens.mm}mm lens`}
          >
            {/* Distance grid lines */}
            <line x1="200" y1="20" x2="200" y2="200" stroke="var(--hairline)" strokeDasharray="3 3" />
            <line x1="360" y1="20" x2="360" y2="200" stroke="var(--hairline)" strokeDasharray="3 3" />
            <line x1="480" y1="20" x2="480" y2="200" stroke="var(--hairline)" strokeDasharray="3 3" />

            {/* Lens cone */}
            <polygon
              points={`70,110 480,${Math.max(16, 110 - halfSpread)} 480,${Math.min(204, 110 + halfSpread)}`}
              fill="var(--accent-tint)"
              stroke="var(--accent)"
              strokeWidth="1.5"
            />

            {/* Camera icon */}
            <rect x="44" y="96" width="28" height="28" fill="var(--ink)" />
            <text
              x="58"
              y="144"
              textAnchor="middle"
              fill="var(--ink)"
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="10"
            >
              CAM
            </text>

            {/* Subject marker at 10 ft */}
            <circle cx="360" cy="110" r="11" fill="var(--ink)" />
            <text
              x="360"
              y="196"
              textAnchor="middle"
              fill="var(--muted)"
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="10"
            >
              10 FT SUBJECT
            </text>
          </svg>
        </div>
        <p className="mt-4 text-sm text-muted">{lens.note}</p>
      </div>
    </div>
  );
}

/* 03 — LIGHTING: Hard Key vs Soft Fill Slider + Interactive 3-Point Rig */
export function LightingDiagram() {
  const [rig, setRig] = React.useState({ key: true, fill: true, back: true });

  const toggle = (lamp: "key" | "fill" | "back") => {
    setRig((prev) => ({ ...prev, [lamp]: !prev[lamp] }));
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <BeforeAfterSlider
          beforeLabel="Hard Backlight"
          afterLabel="Soft Atmosphere"
          ariaLabel="Compare hard doorway backlight versus soft diffused valley atmosphere"
          caption="Left: Elephants Dream (2006, CC BY 2.5) hard doorway contrast. Right: Spring (2019, CC BY-SA 4.0) soft overcast valley diffusion."
          beforeContent={
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/images/open-movies/elephants_dream_01.png"
              alt="Hard doorway backlight contrast in Elephants Dream (2006)"
              className="block h-full w-full object-cover"
            />
          }
          afterContent={
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/images/open-movies/spring_02.jpg"
              alt="Soft misty dawn atmosphere in Spring (2019)"
              className="block h-full w-full object-cover"
            />
          }
        />
      </div>

      <div className="border border-hairline bg-mat p-5 lg:col-span-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted">
            3-Point Overhead
          </span>
          <span className="font-mono text-[11px] text-muted">Toggle lamps</span>
        </div>

        <div className="mb-4 border border-hairline bg-surface-bright p-3">
          <svg
            viewBox="0 0 260 200"
            className="h-auto w-full"
            role="img"
            aria-label="Overhead 3-point lighting setup diagram"
          >
            {/* Active light beams */}
            {rig.key && (
              <polygon
                points="46,144 106,82 138,116"
                fill="var(--accent)"
                opacity="0.22"
              />
            )}
            {rig.fill && (
              <polygon
                points="214,144 154,82 122,116"
                fill="var(--ink)"
                opacity="0.12"
              />
            )}
            {rig.back && (
              <polygon
                points="174,30 112,86 148,104"
                fill="var(--outline-strong)"
                opacity="0.2"
              />
            )}

            {/* Subject */}
            <circle cx="130" cy="96" r="18" fill="var(--ink)" />
            <text
              x="130"
              y="100"
              textAnchor="middle"
              fill="var(--bg)"
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="9"
            >
              SUBJ
            </text>

            {/* Camera */}
            <rect x="116" y="156" width="28" height="18" fill="var(--bg)" stroke="var(--ink)" strokeWidth="1.5" />
            <text
              x="130"
              y="188"
              textAnchor="middle"
              fill="var(--muted)"
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="9"
            >
              CAM
            </text>

            {/* Key */}
            <circle
              cx="46"
              cy="144"
              r="11"
              fill={rig.key ? "var(--accent)" : "var(--bg)"}
              stroke="var(--accent)"
              strokeWidth="1.5"
            />
            <text
              x="46"
              y="168"
              textAnchor="middle"
              fill={rig.key ? "var(--accent)" : "var(--muted)"}
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="9"
            >
              KEY
            </text>

            {/* Fill */}
            <circle
              cx="214"
              cy="144"
              r="11"
              fill={rig.fill ? "var(--ink)" : "var(--bg)"}
              stroke="var(--ink)"
              strokeWidth="1.5"
            />
            <text
              x="214"
              y="168"
              textAnchor="middle"
              fill={rig.fill ? "var(--ink)" : "var(--muted)"}
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="9"
            >
              FILL
            </text>

            {/* Back */}
            <circle
              cx="174"
              cy="30"
              r="9"
              fill={rig.back ? "var(--ink)" : "var(--bg)"}
              stroke="var(--ink)"
              strokeWidth="1.5"
            />
            <text
              x="174"
              y="52"
              textAnchor="middle"
              fill={rig.back ? "var(--ink)" : "var(--muted)"}
              fontFamily="var(--font-jetbrains-mono), monospace"
              fontSize="9"
            >
              BACK
            </text>
          </svg>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(["key", "fill", "back"] as const).map((lamp) => (
            <button
              key={lamp}
              type="button"
              aria-pressed={rig[lamp]}
              onClick={() => toggle(lamp)}
              className={cn(
                "min-h-9 border font-mono text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer",
                rig[lamp]
                  ? lamp === "key"
                    ? "border-accent bg-accent text-on-accent"
                    : "border-ink bg-ink text-bg"
                  : "border-hairline bg-bg text-muted hover:text-ink"
              )}
            >
              {lamp}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 04 — EDITING: Interactive J-Cut, L-Cut, and Match Cut Timelines */
const CUT_MODES = {
  jcut: {
    label: "J-Cut (Audio Leads)",
    summary:
      "The next speaker's voice arrives a second before the picture cuts, pulling the viewer smoothly into the reaction.",
    v1: [
      { span: "col-span-7", text: "SHOT A · SPEAKER 1", style: "dark" },
      { span: "col-span-5", text: "SHOT B · SPEAKER 2", style: "light" },
    ],
    a1: [
      { span: "col-span-5", text: "LINE A", style: "muted" },
      { span: "col-span-7", text: "← LINE B STARTS EARLY", style: "accent" },
    ],
  },
  lcut: {
    label: "L-Cut (Audio Trails)",
    summary:
      "The current speaker's voice carries over after cutting to the listener, letting us read the reaction while words finish.",
    v1: [
      { span: "col-span-5", text: "SHOT A · SPEAKER 1", style: "dark" },
      { span: "col-span-7", text: "SHOT B · LISTENER REACTION", style: "light" },
    ],
    a1: [
      { span: "col-span-8", text: "LINE A CONTINUES →", style: "accent" },
      { span: "col-span-4", text: "ROOM / LINE B", style: "muted" },
    ],
  },
  match: {
    label: "Match Cut (Shape / Motion)",
    summary:
      "Both picture and sound align on a shared visual motion—like a closing door cutting straight to a slamming car trunk.",
    v1: [
      { span: "col-span-6", text: "SHOT A · DOOR CLOSES", style: "dark" },
      { span: "col-span-6", text: "SHOT B · TRUNK SLAMS", style: "accent" },
    ],
    a1: [
      { span: "col-span-6", text: "HINGE + SWOOSH", style: "muted" },
      { span: "col-span-6", text: "SHARED IMPACT SOUND", style: "light" },
    ],
  },
} as const;

export function EditingDiagram() {
  const [mode, setMode] = React.useState<keyof typeof CUT_MODES>("jcut");
  const current = CUT_MODES[mode];

  const tileClass = (style: "dark" | "light" | "muted" | "accent") => {
    if (style === "dark") return "bg-ink text-bg";
    if (style === "accent") return "bg-accent text-on-accent";
    if (style === "muted") return "bg-surface-high text-ink";
    return "border border-ink bg-surface-bright text-ink";
  };

  return (
    <div className="border border-hairline bg-mat p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Timeline · 00:00 — 00:08
        </span>
        <div className="flex flex-wrap border border-hairline bg-bg divide-x divide-hairline">
          {(
            [
              ["jcut", "J-Cut"],
              ["lcut", "L-Cut"],
              ["match", "Match Cut"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer",
                mode === id ? "bg-ink text-bg" : "text-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3 border border-hairline bg-surface-bright p-4 font-mono text-[11px]">
        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-muted">V1</span>
          <div className="grid flex-1 grid-cols-12 gap-1">
            {current.v1.map((block, i) => (
              <div
                key={i}
                className={cn(
                  block.span,
                  "flex min-h-10 items-center px-2.5 overflow-hidden text-ellipsis whitespace-nowrap",
                  tileClass(block.style)
                )}
              >
                {block.text}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="w-8 shrink-0 text-muted">A1</span>
          <div className="grid flex-1 grid-cols-12 gap-1">
            {current.a1.map((block, i) => (
              <div
                key={i}
                className={cn(
                  block.span,
                  "flex min-h-10 items-center px-2.5 overflow-hidden text-ellipsis whitespace-nowrap",
                  tileClass(block.style)
                )}
              >
                {block.text}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <p className="font-mono text-xs uppercase tracking-[0.06em] text-ink">
          {current.label}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{current.summary}</p>
      </div>
    </div>
  );
}

/* 05 — SOUND: Interactive 5-Track Mix Layer Diagram */
const SOUND_TRACKS = [
  { id: "dialogue", label: "01 Dialogue", role: "Lead", bars: [18, 8, 34, 10, 22, 8] },
  { id: "room", label: "02 Room Tone", role: "Glue", bars: [100] },
  { id: "foley", label: "03 Foley", role: "Detail", bars: [10, 42, 12, 36] },
  { id: "ambience", label: "04 Ambience", role: "Space", bars: [65, 35] },
  { id: "music", label: "05 Music", role: "Mood", bars: [25, 50, 25] },
] as const;

export function SoundDiagram() {
  const [cluttered, setCluttered] = React.useState(false);

  return (
    <div className="border border-hairline bg-mat p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
          5-Track Mix Layers · 00:00 — 00:30
        </span>
        <div className="flex border border-hairline bg-bg divide-x divide-hairline">
          <button
            type="button"
            aria-pressed={!cluttered}
            onClick={() => setCluttered(false)}
            className={cn(
              "px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] cursor-pointer",
              !cluttered ? "bg-ink text-bg" : "text-muted hover:text-ink"
            )}
          >
            Clean Mix
          </button>
          <button
            type="button"
            aria-pressed={cluttered}
            onClick={() => setCluttered(true)}
            className={cn(
              "px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] cursor-pointer",
              cluttered ? "bg-accent text-on-accent" : "text-muted hover:text-ink"
            )}
          >
            Cluttered Mix
          </button>
        </div>
      </div>

      <div className="divide-y divide-hairline border border-hairline bg-surface-bright">
        {SOUND_TRACKS.map((track, rowIdx) => {
          const isDialogue = track.id === "dialogue";
          const loudBarHeight = cluttered ? "h-6" : isDialogue ? "h-5" : "h-2";
          return (
            <div key={track.id} className="flex items-center gap-4 px-4 py-3.5">
              <div className="w-28 shrink-0">
                <div className="font-mono text-xs text-ink">{track.label}</div>
                <div className="font-mono text-[10px] uppercase text-muted">
                  {track.role}
                </div>
              </div>
              <div className="flex h-7 flex-1 items-center gap-1">
                {track.bars.map((width, idx) => {
                  const isGap = !isDialogue && track.id === "foley" && idx % 2 === 1;
                  return (
                    <span
                      key={idx}
                      style={{ width: `${width}%` }}
                      className={cn(
                        "transition-all duration-200",
                        isGap
                          ? cluttered
                            ? "h-5 bg-check"
                            : "h-px bg-hairline"
                          : isDialogue
                            ? cluttered
                              ? "h-3 bg-accent/65"
                              : "h-5 bg-accent"
                            : rowIdx === 4 && cluttered
                              ? "h-6 bg-ink"
                              : `${loudBarHeight} bg-ink/75`
                      )}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-muted">
        {cluttered
          ? "When music, foley, and ambience sit at full height together, dialogue gets buried and viewers strain to catch every word."
          : "Dialogue leads clearly while room tone fills quiet edits smoothly. Foley and music step back underneath spoken lines."}
      </p>
    </div>
  );
}

/* 06 — BUDGET: Interactive Proportional Allocation Comparison */
const BUDGET_TIERS = [
  {
    id: "no_budget",
    label: "No Budget ($0–$2K)",
    segments: [
      { name: "Gear", pct: 15, color: "bg-ink" },
      { name: "Crew & Food", pct: 30, color: "bg-muted" },
      { name: "Locations", pct: 40, color: "bg-accent" },
      { name: "Post & Sound", pct: 15, color: "bg-outline-strong" },
    ],
    note: "Most spending goes toward keeping borrowed locations and feeding a tiny crew well. Sound prep on set saves money later.",
  },
  {
    id: "low",
    label: "Low Budget ($2K–$50K)",
    segments: [
      { name: "Gear", pct: 20, color: "bg-ink" },
      { name: "Crew & Food", pct: 45, color: "bg-muted" },
      { name: "Locations", pct: 20, color: "bg-accent" },
      { name: "Post & Sound", pct: 15, color: "bg-outline-strong" },
    ],
    note: "Paying key department heads (sound mixer, gaffer, 1st AD) usually improves the film more than upgrading the camera body.",
  },
  {
    id: "indie",
    label: "Indie ($50K–$1M)",
    segments: [
      { name: "Gear", pct: 18, color: "bg-ink" },
      { name: "Crew & Food", pct: 52, color: "bg-muted" },
      { name: "Locations", pct: 14, color: "bg-accent" },
      { name: "Post & Sound", pct: 16, color: "bg-outline-strong" },
    ],
    note: "Full union or experienced crew rates take the majority of the budget, protecting schedule reliability and final polish.",
  },
] as const;

export function BudgetDiagram() {
  const [selected, setSelected] = React.useState<(typeof BUDGET_TIERS)[number]["id"]>("no_budget");
  const activeTier = BUDGET_TIERS.find((tier) => tier.id === selected) ?? BUDGET_TIERS[0];

  return (
    <div className="border border-hairline bg-mat p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 font-mono text-xs uppercase tracking-[0.06em] text-muted">
        <span>Typical Allocation by Tier</span>
        <span>Gear · Crew · Locations · Post</span>
      </div>

      <div className="space-y-4">
        {BUDGET_TIERS.map((tier) => {
          const isActive = tier.id === selected;
          return (
            <button
              key={tier.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setSelected(tier.id)}
              className={cn(
                "block w-full border p-3.5 text-left transition-colors cursor-pointer",
                isActive
                  ? "border-ink bg-surface-bright"
                  : "border-hairline bg-bg hover:border-outline-strong"
              )}
            >
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
                <span className={isActive ? "text-ink font-medium" : "text-muted"}>
                  {tier.label}
                </span>
                <span className="text-muted">
                  {tier.segments.map((seg) => `${seg.pct}%`).join(" / ")}
                </span>
              </div>
              <div className="flex h-6 w-full overflow-hidden">
                {tier.segments.map((seg) => (
                  <div
                    key={seg.name}
                    style={{ width: `${seg.pct}%` }}
                    title={`${seg.name}: ${seg.pct}%`}
                    className={cn(seg.color, "h-full")}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-4 font-mono text-[11px] uppercase tracking-[0.05em] text-muted">
        {activeTier.segments.map((seg) => (
          <span key={seg.name} className="inline-flex items-center gap-1.5">
            <span className={cn("inline-block h-2.5 w-2.5", seg.color)} aria-hidden="true" />
            <span>
              {seg.name} ({seg.pct}%)
            </span>
          </span>
        ))}
      </div>

      <p className="mt-3 text-sm leading-relaxed text-muted">{activeTier.note}</p>
    </div>
  );
}

export function GuideDiagramBySlug({ slug }: { slug: GuideSlug }) {
  switch (slug) {
    case "directing":
      return <DirectingDiagram />;
    case "camera":
      return <CameraDiagram />;
    case "lighting":
      return <LightingDiagram />;
    case "editing":
      return <EditingDiagram />;
    case "sound":
      return <SoundDiagram />;
    case "budget":
      return <BudgetDiagram />;
  }
}
