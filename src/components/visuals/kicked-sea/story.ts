import { createTimeline } from '../../plate/timeline';
import type { FilmCue, FilmScene } from '../../plate/text';

export const CUES = [
  {
    at: 0,
    title: "A kicked pendulum",
    text: "Take a pendulum, let it swing freely, and kick it once a second with a force that depends on where it is. Record its angle and speed after each kick.",
    sources: [1, 16],
  },
  {
    at: 10500,
    title: "Curves into sea",
    text: "Pictures of it are in every textbook on dynamics: at small kick strength, neat curves; at larger strength, a growing \"chaotic sea\" of scattered points with islands of order floating in it.",
    sources: [1, 16],
  },
  {
    at: 23500,
    title: "Random starts",
    text: "Everyone who has drawn these pictures believes the sea has positive area",
    sources: [1],
  },
  {
    at: 29000,
    title: "Sinai's question",
    text: "Yakov Sinai conjectured as much. Nobody could prove it for a single value of the kick strength.",
    sources: [4, 6],
  },
  {
    at: 35500,
    title: "Every large kick",
    text: "On 23 September 2026 OpenAI posted a paper claiming it for every sufficiently large kick.",
    sources: [1],
  },
  {
    at: 42000,
    title: "Sea or dust",
    text: "The pictures cannot distinguish a sea of positive area from a dense dust of area zero.",
    sources: [1],
  },
  {
    at: 48500,
    title: "Nearby starts",
    text: "The Lyapunov exponent of a point measures the exponential rate at which nearby orbits pull apart",
    sources: [1],
  },
  {
    at: 56000,
    title: "Area and entropy",
    text: "So the entropy is positive exactly when the Lyapunov exponent is positive on a set of positive area.",
    sources: [1, 11],
  },
  {
    at: 63000,
    title: "Stretching",
    text: "For large $k$ the map stretches almost everything by a factor of about $2\\pi k$ at each step, which pushes toward positive exponents.",
    sources: [1],
  },
  {
    at: 72000,
    title: "Two strips",
    text: "But wherever $\\cos(2\\pi x)$ is near zero, along two vertical strips, the stretching turns and can cancel what came before.",
    sources: [1, 8],
  },
  {
    at: 80000,
    title: "The shortfall",
    text: "Measure, at each time scale, how far orbits fall short of the maximal possible stretching.",
    sources: [1],
  },
  {
    at: 86500,
    title: "Across scales",
    text: "If the exponent were zero almost everywhere, this shortfall would tend to one as the time scale grows, while at any fixed time scale it tends to zero as $k$ grows.",
    sources: [1],
  },
  {
    at: 97500,
    title: "A later bound",
    text: "Siniša Slijepčević's preprint of 6 November 2026 builds on this paper and claims that for astronomically large kicks the entropy is $\\log k$ up to a fixed error.",
    sources: [17],
  },
  {
    at: 108500,
    title: "Three machine checks",
    text: "MathVet, an independent review site, reports that the formal proofs of all three Lean statements pass the checker Comparator, run in a sandbox.",
    sources: [2, 18],
  },
  {
    at: 118000,
    title: "Unreviewed",
    text: "Neither is a referee's verdict, and the status on this page stays \"unreviewed\".",
    sources: [17, 18],
  },
] as const satisfies readonly FilmCue[];

export const FILM_DURATION = 120000;

export const TIMELINE = createTimeline(CUES, FILM_DURATION, 250);

export const SCENES = [
  { title: 'The picture', first: 0 },
  { title: 'The question', first: 3 },
  { title: 'What chaos means', first: 6 },
  { title: 'How the claimed proof goes', first: 8 },
  { title: 'Since the paper', first: 12 },
  { title: 'Where it stands', first: 14 },
] as const satisfies readonly FilmScene[];
