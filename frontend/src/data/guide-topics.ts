import type { Department } from "@/lib/types";

export type GuideSlug =
  | "directing"
  | "camera"
  | "lighting"
  | "editing"
  | "sound"
  | "budget";

export interface GlossaryEntry {
  term: string;
  meaning: string;
}

export interface CrewRoleEntry {
  title: string;
  responsibility: string;
}

export interface GuideTopic {
  slug: GuideSlug;
  index: string;
  label: string;
  department: Department;
  title: string;
  summary: string;
  coverImage: string;
  coverAlt: string;
  coverCredit: string;
  diagramTitle: string;
  coreIdea: string;
  practicalRules: string[];
  roles: CrewRoleEntry[];
  glossary: GlossaryEntry[];
}

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    slug: "directing",
    index: "01",
    label: "Directing",
    department: "directing",
    title: "Blocking & the 180° Line",
    summary:
      "Deciding where actors stand, how they move through a room, and how the camera stays clear about who is looking at whom.",
    coverImage: "/images/open-movies/tears_of_steel_02.jpg",
    coverAlt: "Two-shot across a bridge in Tears of Steel (2012)",
    coverCredit: "Tears of Steel (2012) · CC BY 3.0 Blender",
    diagramTitle: "180° Eyeline Axis & Camera Placement",
    coreIdea:
      "Draw an imaginary line connecting two characters who are talking. Keep every camera setup on one side of that line so left-to-right eye direction stays consistent when you cut between shots.",
    practicalRules: [
      "Rehearse blocking with actors in the real room before marking camera positions.",
      "Use doorways, tables, and shifts in posture to show power changes without extra dialogue.",
      "Only cross the 180° line when the audience watches the camera move across it or cuts to a neutral shot directly on the line.",
    ],
    roles: [
      {
        title: "Director",
        responsibility: "Guides performance, blocking, tone, and how each beat serves the story.",
      },
      {
        title: "First Assistant Director (1st AD)",
        responsibility: "Runs the daily schedule, calls rolls, and keeps the set safe and on time.",
      },
      {
        title: "Script Supervisor",
        responsibility: "Tracks eyelines, props, hand movements, and dialogue continuity across takes.",
      },
    ],
    glossary: [
      {
        term: "Blocking",
        meaning: "The planned movement and standing positions of actors inside a scene.",
      },
      {
        term: "Eyeline",
        meaning: "The direction an actor looks off-camera so it matches the other person's screen position.",
      },
      {
        term: "Coverage",
        meaning: "The set of shot angles (wide, medium, close-up) filmed so the editor can assemble the scene.",
      },
    ],
  },
  {
    slug: "camera",
    index: "02",
    label: "Camera",
    department: "camera",
    title: "Shot Sizes & Focal Length",
    summary:
      "Choosing the lens and frame distance that match the room and tension—without relying on expensive bodies or constant movement.",
    coverImage: "/images/open-movies/cosmos_laundromat_01.jpg",
    coverAlt: "Symmetrical wide laundromat shot in Cosmos Laundromat (2015)",
    coverCredit: "Cosmos Laundromat (2015) · CC BY-SA 4.0 Blender",
    diagramTitle: "Focal Length Field of View",
    coreIdea:
      "Wide lenses (24mm) show more of the room and exaggerate distance. Normal lenses (50mm) feel close to human sight. Longer lenses (85mm) tighten the frame, flatten distance between background and subject, and isolate faces.",
    practicalRules: [
      "Start with a wide establishing shot only if geography matters to the scene.",
      "Changing focal length changes perspective and background size—moving closer feels more urgent than zooming in.",
      "Keep headroom and eyeline height consistent across matching dialogue close-ups.",
    ],
    roles: [
      {
        title: "Director of Photography (DP)",
        responsibility: "Plans framing, lens choices, camera movement, and lighting style with the director.",
      },
      {
        title: "Camera Operator",
        responsibility: "Frames and operates the camera smoothly during each take.",
      },
      {
        title: "1st Assistant Camera (Focus Puller)",
        responsibility: "Maintains sharp focus, swaps lenses, and manages camera prep.",
      },
    ],
    glossary: [
      {
        term: "Focal Length",
        meaning: "Measured in millimeters (mm); smaller numbers give a wider view, larger numbers zoom tighter.",
      },
      {
        term: "Depth of Field",
        meaning: "How much of the scene in front of and behind the subject stays in sharp focus.",
      },
      {
        term: "Aspect Ratio",
        meaning: "The width-to-height shape of the frame, such as 16:9 (1.78:1) or widescreen 2.39:1.",
      },
    ],
  },
  {
    slug: "lighting",
    index: "03",
    label: "Lighting",
    department: "lighting",
    title: "Shaping Light & Contrast",
    summary:
      "Deciding where shadows fall rather than blasting a room evenly. One controlled bounce often outperforms three bare lamps.",
    coverImage: "/images/open-movies/elephants_dream_01.png",
    coverAlt: "Hard doorway backlight in Elephants Dream (2006)",
    coverCredit: "Elephants Dream (2006) · CC BY 2.5 Blender",
    diagramTitle: "Hard Backlight vs Soft Atmosphere & 3-Point Rig",
    coreIdea:
      "Light quality depends on the size of the source relative to the subject. A bare small bulb makes hard, crisp shadows; bouncing that same bulb off a white sheet or muslin turns it into a broad, soft key that wraps gently around faces.",
    practicalRules: [
      "Turn off competing overhead fluorescents first—subtraction creates depth faster than adding more lamps.",
      "Use negative fill (black cloth or foam core) on the shadow side to bring back shape on bright walls.",
      "Match color temperature (warm 2700K tungsten vs cool 5600K daylight) before rolling so skin tones stay clean.",
    ],
    roles: [
      {
        title: "Gaffer",
        responsibility: "Head lighting technician who builds and shapes the DP's lighting plan safely.",
      },
      {
        title: "Key Grip",
        responsibility: "Shapes light with flags, diffusion, and black solids, and handles rigging and camera support.",
      },
      {
        title: "Best Boy Electric / Grip",
        responsibility: "Manages crew scheduling, power distribution, and gear inventory.",
      },
    ],
    glossary: [
      {
        term: "Key Light",
        meaning: "The main light establishing direction, mood, and exposure on the subject.",
      },
      {
        term: "Fill Light",
        meaning: "Softer secondary light or bounce that lifts shadow detail without erasing contrast.",
      },
      {
        term: "Back Light (Hair/Rim)",
        meaning: "Light placed behind the subject to separate shoulders and hair from the background.",
      },
    ],
  },
  {
    slug: "editing",
    index: "04",
    label: "Editing",
    department: "editing",
    title: "Pacing, J-Cuts & L-Cuts",
    summary:
      "Controlling attention and rhythm by deciding when sound leads picture, when silence holds tension, and which frame carries the cut.",
    coverImage: "/images/open-movies/tears_of_steel_03.jpg",
    coverAlt: "Close-up reaction frame in Tears of Steel (2012)",
    coverCredit: "Tears of Steel (2012) · CC BY 3.0 Blender",
    diagramTitle: "Timeline Cuts: J-Cut, L-Cut & Match Cut",
    coreIdea:
      "Hard cuts where both sound and picture jump at the exact same frame can feel stiff in conversation. Letting the next speaker's voice arrive early (J-cut) or holding the previous voice over a reaction shot (L-cut) keeps dialogue fluid.",
    practicalRules: [
      "Cut on emotion and eye turns before worrying about exact hand continuity.",
      "Trim dead pauses between lines when pace drags, unless the silence itself is doing work.",
      "Use reaction shots to rescue weak line deliveries or smooth over mismatched pacing.",
    ],
    roles: [
      {
        title: "Picture Editor",
        responsibility: "Shapes scene order, pacing, performances, and visual rhythm from dailies.",
      },
      {
        title: "Assistant Editor",
        responsibility: "Syncs sound, organizes bins and metadata, and prepares turnovers for sound and color.",
      },
      {
        title: "Colorist",
        responsibility: "Balances exposure and matches color between shots after picture lock.",
      },
    ],
    glossary: [
      {
        term: "J-Cut",
        meaning: "Audio from the next shot starts before the picture cuts to it.",
      },
      {
        term: "L-Cut",
        meaning: "Audio from the current shot continues playing after the picture cuts away.",
      },
      {
        term: "Match Cut",
        meaning: "Cutting between two shots with matching shape, motion, or action to link scenes cleanly.",
      },
    ],
  },
  {
    slug: "sound",
    index: "05",
    label: "Sound",
    department: "sound",
    title: "Clean Dialogue & Mix Layers",
    summary:
      "Viewers forgive soft focus far faster than muddy voices. Capture dry dialogue and room tone on set, then layer the world underneath.",
    coverImage: "/images/open-movies/spring_02.jpg",
    coverAlt: "Dialogue-free mountain valley atmosphere in Spring (2019)",
    coverCredit: "Spring (2019) · CC BY-SA 4.0 Blender",
    diagramTitle: "5-Track Sound Mix Layers",
    coreIdea:
      "Great film sound is built in quiet, separated layers. If every track fights for the same frequencies—loud traffic, bright music, echoing dialogue—nothing reads clearly. Keeping dialogue clean and leaving breathing room lets small details land.",
    practicalRules: [
      "Hang moving blankets or soft coats just outside frame to cut slap echo before hitting record.",
      "Record 30–60 seconds of quiet room tone in every location with nobody talking or moving.",
      "Put dialogue first in the mix; dip music and ambience underneath spoken lines.",
    ],
    roles: [
      {
        title: "Production Sound Mixer",
        responsibility: "Records dialogue on set, sets levels, and delivers clean labeled tracks.",
      },
      {
        title: "Boom Operator",
        responsibility: "Places the shotgun or hypercardioid mic just out of frame aimed at the speaker.",
      },
      {
        title: "Sound Designer / Re-Recording Mixer",
        responsibility: "Builds ambience and foley layers and balances the final mix.",
      },
    ],
    glossary: [
      {
        term: "Room Tone",
        meaning: "The natural quiet sound of an empty location, used to fill gaps between dialogue cuts.",
      },
      {
        term: "Foley",
        meaning: "Everyday sounds—footsteps, cloth, doors—recorded in sync with picture in post.",
      },
      {
        term: "ADR",
        meaning: "Re-recording an actor's lines in a studio when on-set audio cannot be saved.",
      },
    ],
  },
  {
    slug: "budget",
    index: "06",
    label: "Budget",
    department: "budget",
    title: "Where the Money Goes",
    summary:
      "Low-budget filmmaking is choosing what to pay for and what to solve with time, staging, and simpler locations.",
    coverImage: "/images/open-movies/sintel_01.png",
    coverAlt: "Open movie frame from Sintel (2010)",
    coverCredit: "Sintel (2010) · CC BY 3.0 Blender",
    diagramTitle: "Typical Allocation by Budget Tier",
    coreIdea:
      "Beginners often spend most of their money renting expensive camera bodies. Working crews prioritize clean sound, dependable food and transport, and controlled locations—because those choices show up in every single frame.",
    practicalRules: [
      "Cut pages or combine locations before cutting meal quality, safety, or sound prep.",
      "Borrow practical props and wardrobe instead of buying or renting rarely seen background dressing.",
      "Hold back 10% as contingency for weather, overtime, or hard drives.",
    ],
    roles: [
      {
        title: "Producer",
        responsibility: "Builds the plan, secures locations and funding, and protects the film from start to finish.",
      },
      {
        title: "Line Producer / Production Manager",
        responsibility: "Turns the script into a realistic line-item budget and tracks daily spending.",
      },
      {
        title: "Location Manager",
        responsibility: "Finds practical locations, handles permits, and checks noise and power access early.",
      },
    ],
    glossary: [
      {
        term: "Contingency",
        meaning: "Reserve cash set aside for unexpected costs such as rain delays or damaged gear.",
      },
      {
        term: "Day-Player",
        meaning: "A crew or cast member hired only for specific shoot days rather than the full schedule.",
      },
      {
        term: "In-Kind Support",
        meaning: "Borrowed gear, donated meals, or free location access traded for credit instead of cash.",
      },
    ],
  },
];

export function getGuideTopicBySlug(slug: string): GuideTopic | undefined {
  return GUIDE_TOPICS.find((topic) => topic.slug === slug);
}
