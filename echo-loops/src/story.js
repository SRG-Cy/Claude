// "Line 7 — The Last Train". All narrative text lives here.
export const INTRO = {
  title: 'ECHO CENTRAL · 02:14',
  text: 'You do not remember arriving. The board says the last train is delayed. The board has said that for a very long time.',
};

// pa: announcer lines [seconds after level start, text]. logs: maintenance tablets on the benches.
export const STORY = [
  {
    pa: [[1.5, 'Attention. Line 7 services are suspended. Please remain behind the yellow line.'],
         [9, 'This station has been closed since 02:14. Please stay calm.']],
    firstEcho: 'Loop protection: motion recorded. Replaying.',
    logs: [{ bench: 0, title: 'MAINTENANCE LOG 01 — T. OKORO',
      text: 'Signal fault at 02:14. The controller panicked and engaged loop protection: replay the last sixty seconds on repeat so nobody on the platform is hurt. It worked, in a way. Nobody has been hurt since.' }],
    done: 'The gate lifted for something that was not there a minute ago. You are starting to understand what "loop protection" means.',
  },
  {
    pa: [[1.5, 'Platform two. Two-key authorisation is required for the east shutter.']],
    firstEcho: 'Second echo registered.',
    logs: [{ bench: 1, title: 'MAINTENANCE LOG 02 — T. OKORO',
      text: 'Shutters need two plates held at once. I held one myself for what felt like hours. Then I looked down and I was holding both. I do not remember the second time.' }],
    done: 'Two plates, one door. You keep catching yourself nodding at a shape that nods back.',
  },
  {
    pa: [[1.5, 'Platform three. Do not stand behind the yellow line.'],
         [14, 'Passengers are reminded that unattended echoes will be removed.']],
    firstEcho: 'Echo registered. Please do not speak to it.',
    logs: [{ bench: 2, title: 'MAINTENANCE LOG 03 — T. OKORO',
      text: 'I have started seeing them between the pillars. They walk the way I walk. They favour the left foot, like me. They are always me. The system cannot tell a person from a recording.' }],
    done: 'Each echo opened the way for the next. Somewhere ahead, the last platform is humming.',
  },
  {
    pa: [[1.5, 'Last train arriving at platform four. Doors will hold open. Doors will hold open. Doors will hold open.']],
    firstEcho: 'Echo registered. Doors hold as long as something stands on the plate.',
    logs: [{ bench: 0, title: 'MAINTENANCE LOG 04 — T. OKORO',
      text: 'The doors hold as long as ANYTHING is standing on the plate. The system does not care what. So I have stopped looking for a way to stop the loop. Someone has to hold the door for the last train. I will stay.' }],
    done: '',
  },
];

export const ENDING = {
  title: 'SERVICE RESUMED',
  sub: 'YOU WALK OUT INTO DAYLIGHT',
  text: [
    'Behind you, an echo stands on the last plate, holding the door. It will hold it forever. It does not need to be told twice.',
    'You think about log 04. About the left foot. About how the first loop was the only one that was ever real, and how long ago that was.',
    'Somewhere below, an echo of you is still holding the door. You are not sure which of you walked out.',
  ],
};
