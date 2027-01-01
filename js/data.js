export const VENUES = [
  { id: 'pub', label: 'Pub / Mates', allowedCrowds: ['Close Mates', 'Safe for Work', 'Parents'] },
  { id: 'work', label: 'Work / Networking', allowedCrowds: ['Safe for Work'] },
  { id: 'dinner', label: 'Dinner Party', allowedCrowds: ['Safe for Work', 'Parents', 'Close Mates'] },
  { id: 'family', label: 'Family / Parents', allowedCrowds: ['Parents', 'Safe for Work'] },
  { id: 'coffee', label: 'Coffee Catch-Up', allowedCrowds: ['Safe for Work', 'Parents', 'Close Mates'] }
];

export const PARTNER_PERSONAS = [
  { id: 'mate', name: 'Ball-Busting Mate', tone: 'Dry, teasing, quick to call out over-explaining or weak comebacks. UK/Aussie pub banter vibe.' },
  { id: 'coworker', name: 'Dry Coworker', tone: 'Deadpan, corporate-adjacent, subtly sarcastic, appreciates sharp understatement over loud jokes.' },
  { id: 'stranger', name: 'Friendly Stranger', tone: 'Warm, curious, conversational. Rewards playful pivots, light callbacks, and easy charm.' },
  { id: 'parent', name: 'Literal Parent', tone: 'Takes jokes slightly too literally, asks practical follow-up questions. Great for warm deadpan and pivots.' }
];

export const CRUTCH_CONSTRAINTS = {
  'Over-explaining': 'Max 8 words. Cut the setup.',
  'Filler words': 'Zero "like", "um", or "basically".',
  'Burying the lead': 'Put the funniest word last.',
  'Playing it too safe': 'Commit 20% harder to the bit.'
};

export const WIT_MUSCLES = [
  { id: 'Deadpan', cue: 'Try dry understatement—say it completely straight.' },
  { id: 'Escalation', cue: 'Agree with their premise and push it one step further.' },
  { id: 'Callback', cue: 'Weave a detail from earlier back into the punch.' },
  { id: 'Warm Pivot', cue: 'Acknowledge it lightly and steer to a fresher angle.' },
  { id: 'Self-Deprecation', cue: 'Own the flaw with confidence—never sound apologetic.' }
];

export const RECAP_PROMPTS = [
  'What was the funniest or most mildly annoying 30 seconds of today?',
  'Who did you talk to today, and what are they up to?',
  'Drop a voice dump: a moment from today, a podcast takeaway, or a story...',
  'Anything worth remembering from today—or a moment you froze on?'
];

export const BANTER_SCENARIOS = {
  snap: [
    { setup: "You're 12 minutes late to coffee. They glance at their watch: 'Traffic, or did you just lose a fight with your alarm?'", models: ["Alarm won round one, I'm here on a technicality.", "I was on time in a much better timezone.", "Traffic. Mostly between my bed and the kettle."] },
    { setup: "You tell a dry joke at the table. Total silence. One person blinks slowly.", models: ["Tough crowd. I'll send the punchline in a follow-up email.", "Alright, that one killed in rehearsal.", "Moving swiftly on before I lose the room completely."] },
    { setup: "They say: 'I tried to fix my own sink yesterday and now I have a very expensive water feature.'", models: ["Look at you, adding curb appeal indoors.", "How many YouTube tutorials deep were you before calling a plumber?", "Honestly, indoor fountains are huge right now."] },
    { setup: "A friend sees your new jacket: 'Big purchase. Are we dressing for a promotion or a midlife crisis?'", models: ["Ideally both, saves me a second trip.", "Midlife crisis, but on a reasonable budget.", "Promotion. Tell my boss it's working."] },
    { setup: "You drop your fork loudly in a quiet restaurant. Your friend whispers: 'Nailed it.'", models: ["Just checking the acoustics.", "That's my signature move, wait for the soup.", "Someone had to break the tension in here."] }
  ],
  rally: [
    { setup: "At a dinner party, someone says: 'I don't really watch TV, I prefer reading.'", models: ["Respect. I also lie at dinner parties.", "Wild, I mostly just stare at a wall between podcasts."] },
    { setup: "They say: 'My brother just got into ultramarathons and it's his entire personality now.'", models: ["Give him a week, he'll start bringing gels to brunch.", "That's tough—when's the intervention?"] },
    { setup: "Someone asks: 'So what do you actually do all day at work?'", models: ["Mostly translate spreadsheets into polite panic.", "I move numbers around until everyone feels calmer."] },
    { setup: "They say: 'I'm trying to cut back on coffee, so I'm currently running on pure spite.'", models: ["Spite is underrated—zero jitters, great longevity.", "I'll stand back until noon just to be safe."] }
  ],
  rapid: [
    { setup: "Overrated everyday object?" },
    { setup: "Worst thing to hear from a pilot?" },
    { setup: "Petty hill you'll gladly die on?" },
    { setup: "Sign someone has their life completely together?" },
    { setup: "Worst possible first-date activity?" },
    { setup: "Something that feels illegal but isn't?" },
    { setup: "Best excuse for leaving a party early?" },
    { setup: "Most chaotic thing to bring to a potluck?" }
  ]
};

export const RESCUE_DRAWER = [
  {
    situation: 'Forgot Someone’s Name',
    lines: [
      "I'm blanking on your name—hit me with it again so I actually lock it in.",
      "Introduce them to a friend next to you so they say their own name.",
      "Remind me how you spell your name? (Only works if it's not 'Bob'.)"
    ]
  },
  {
    situation: 'Graceful Exit',
    lines: [
      "I'm going to grab a refill and say hi to a couple folks—great catching up.",
      "I'll let you mingle, but let's pick up that thread later.",
      "I've got an early morning, so I'm going to duck out while I'm still sharp."
    ]
  },
  {
    situation: 'Recovering a Flat Joke',
    lines: [
      "Tough room. I'll workshop that one for next week.",
      "Alright, that sounded way better in my head.",
      "Not my finest work—moving on."
    ]
  },
  {
    situation: 'Pivoting Off an Awkward Topic',
    lines: [
      "Fair enough—on a completely different note, how's [Thread] going?",
      "Heavy stuff. Let's lighten the mood—what's been the highlight of your week?",
      "I'll leave that one to the experts. What are you up to this weekend?"
    ]
  }
];
