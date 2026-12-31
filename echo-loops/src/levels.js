// Level data. Hall is x in [-6, 6]; walkable platform is x in [-6, 3.4] (track pit east of that).
// The player starts at the +z end and walks toward -z. A plate (id) opens every gate that lists it in `needs`
// for as long as the player or any echo is standing on it.
export const LEVELS = [
  {
    name: 'PLATFORM 1', title: 'The Turnstile', loopTime: 40,
    zMax: 14, zMin: -16, spawn: { x: 0.4, z: 11.4 }, exitX: -1.2,
    plates: [{ id: 'A', x: -3.6, z: 6.5 }],
    gates: [{ id: 'G1', z: 0, needs: ['A'] }],
    pillars: [10, -8, -12],
    vents: [{ x: 2.4, z: -6 }, { x: -4.9, z: 8.5 }], leaks: [{ x: -2.4, z: -4.5 }],
    hint: 'Step on the glowing plate, then press R. Your echo will hold it down for you.',
  },
  {
    name: 'PLATFORM 2', title: 'Two Locks', loopTime: 45,
    zMax: 14, zMin: -16, spawn: { x: 0.4, z: 11.4 }, exitX: -1.2,
    plates: [{ id: 'A', x: -4.4, z: 8.5 }, { id: 'B', x: 2.2, z: 5 }],
    gates: [{ id: 'G1', z: -1, needs: ['A', 'B'] }],
    pillars: [11, -7, -11],
    vents: [{ x: 2.7, z: -7 }, { x: -4.9, z: 2 }], leaks: [{ x: 0.3, z: 6.8 }],
    hint: 'One door, two locks. You are going to need two echoes.',
  },
  {
    name: 'PLATFORM 3', title: 'The Chain', loopTime: 55,
    zMax: 16, zMin: -24, spawn: { x: 0.4, z: 13.4 }, exitX: -1.2,
    plates: [{ id: 'A', x: -3.6, z: 10 }, { id: 'B', x: 1.8, z: -2.5 }],
    gates: [{ id: 'G1', z: 4, needs: ['A'] }, { id: 'G2', z: -10, needs: ['B'] }],
    pillars: [8, -6, -15, -19],
    vents: [{ x: 2.6, z: 9 }, { x: -4.9, z: -14 }], leaks: [{ x: -2.4, z: -17.5 }, { x: 0.6, z: 12 }],
    hint: 'Each echo can open the way for the next one.',
  },
  {
    name: 'PLATFORM 4', title: 'Last Train', loopTime: 65,
    zMax: 18, zMin: -34, spawn: { x: 0.4, z: 15.4 }, exitX: -1.2,
    plates: [{ id: 'A', x: -3.8, z: 13 }, { id: 'B', x: 2, z: 3 }, { id: 'C', x: -3.8, z: -7 }],
    gates: [{ id: 'G1', z: 8, needs: ['A'] }, { id: 'G2', z: -2, needs: ['B'] }, { id: 'G3', z: -13, needs: ['C'] }],
    pillars: [11, -5, -9, -19, -24],
    vents: [{ x: 2.6, z: -9 }, { x: -4.9, z: 5 }, { x: 2.6, z: -26 }], leaks: [{ x: -2.2, z: -21 }, { x: 0.8, z: 10 }],
    hint: 'Three gates, three echoes. Plan your loops. The last train will not wait.',
  },
];
