export const VENUES = [
  { id: 'pub', label: 'Pub / Mates', allowedCrowds: ['Close Mates', 'Safe for Work', 'Parents'] },
  { id: 'work', label: 'Work / Networking', allowedCrowds: ['Safe for Work'] },
  { id: 'dinner', label: 'Dinner Party', allowedCrowds: ['Safe for Work', 'Parents', 'Close Mates'] },
  { id: 'family', label: 'Family / Parents', allowedCrowds: ['Parents', 'Safe for Work'] },
  { id: 'coffee', label: 'Coffee Catch-Up', allowedCrowds: ['Safe for Work', 'Parents', 'Close Mates'] }
];

export const VOICE_STYLES = [
  {
    id: 'deadpan',
    label: 'Dry & Deadpan',
    prompt: 'Dry, understated, deadpan wit. Crisp phrasing, zero exclamation marks, never tries too hard.'
  },
  {
    id: 'warm',
    label: 'Warm & Observational',
    prompt: 'Warm, relatable, observational charm. Easygoing pub cadence, light self-awareness, natural rhythm.'
  },
  {
    id: 'sharp',
    label: 'Sharp & Playful',
    prompt: 'Quick, playful, teasing banter with clean pivots and confident callbacks, without sounding mean.'
  }
];

export const PARTNER_PERSONAS = [
  {
    id: 'mate',
    name: 'Ball-Busting Mate',
    tone: 'Dry, teasing, quick to call out over-explaining or weak comebacks. UK/Aussie pub banter vibe.',
    ttsStyle: 'Speak in a dry, amused, lightly teasing conversational tone like a close friend at a pub.'
  },
  {
    id: 'coworker',
    name: 'Dry Coworker',
    tone: 'Deadpan, corporate-adjacent, subtly sarcastic, appreciates sharp understatement over loud jokes.',
    ttsStyle: 'Speak in a flat, deadpan, subtly sarcastic office-coffee tone.'
  },
  {
    id: 'stranger',
    name: 'Friendly Stranger',
    tone: 'Warm, curious, conversational. Rewards playful pivots, light callbacks, and easy charm.',
    ttsStyle: 'Speak in a warm, relaxed, curious conversational tone.'
  },
  {
    id: 'parent',
    name: 'Literal Parent',
    tone: 'Takes jokes slightly too literally, asks practical follow-up questions. Great for warm deadpan and pivots.',
    ttsStyle: 'Speak in an earnest, slightly literal, practical conversational tone.'
  }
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
  'Dump anything from today: a moment, someone you saw, or a podcast takeaway...',
  'Who did you talk to today, and what is new in their world?',
  'What was the funniest or most mildly annoying 30 seconds of today?',
  'Drop a voice note—Flint will sort recaps, people threads, stories, and notes.'
];

export const SNAP_CATEGORIES = [
  'All',
  'Volley',
  'Bomb Recovery',
  'Hook Spotter',
  'The Drop-In',
  'Hot Take',
  'My Froze Moments'
];

export const BANTER_SCENARIOS = {
  snap: [
    { category: 'Volley', setup: "You're 12 minutes late to coffee. They glance at their watch: 'Traffic, or did you just lose a fight with your alarm?'" },
    { category: 'Volley', setup: "A friend sees your new jacket: 'Big purchase. Are we dressing for a promotion or a midlife crisis?'" },
    { category: 'Volley', setup: "You drop your fork loudly in a quiet restaurant. Your friend whispers: 'Nailed it.'" },
    { category: 'Volley', setup: "You order decaf at 3 PM. Your mate looks disappointed: 'Who hurt you?'" },

    { category: 'Bomb Recovery', setup: "You tell a dry joke at the table. Total silence. One person blinks slowly." },
    { category: 'Bomb Recovery', setup: "You go in for a fist bump, they go for a handshake, and you end up awkwardly holding their fist." },
    { category: 'Bomb Recovery', setup: "You forget the punchline halfway through a story and everyone is still staring at you." },
    { category: 'Bomb Recovery', setup: "You enthusiastically wave at someone across the room—they were waving at the person behind you." },

    {
      category: 'Hook Spotter',
      setup: "They say: 'Busy week—we're migrating servers at work, my neighbor got an aggressively loud parrot, and I'm finally painting the hallway.'",
      boringBait: 'Migrating servers at work',
      hiddenHooks: ['The aggressively loud parrot', 'Why "finally" painting the hallway']
    },
    {
      category: 'Hook Spotter',
      setup: "They say: 'Weekend was pretty quiet. Caught up on laundry, got accidentally roped into a 5K by my sister, and meal-prepped some chicken.'",
      boringBait: 'Laundry or meal-prepping chicken',
      hiddenHooks: ['How you get "accidentally" roped into a 5K', 'What kind of persuasion the sister used']
    },
    {
      category: 'Hook Spotter',
      setup: "They say: 'I'm just glad it's Friday. Quarter-end reports were brutal, my dog learned how to open the pantry, and traffic on the bridge was awful.'",
      boringBait: 'Quarter-end reports or bridge traffic',
      hiddenHooks: ['What the dog stole from the pantry', 'How smart the dog is getting']
    },
    {
      category: 'Hook Spotter',
      setup: "They say: 'Not much new—waiting on a contractor quote, trying to quit afternoon coffee so I'm running on pure spite, and watching that new thriller.'",
      boringBait: 'Contractor quote or TV show',
      hiddenHooks: ['Running on pure spite', 'How long the coffee ban is realistically going to last']
    },

    { category: 'Hot Take', setup: "Drop your opening take (1–2 crisp sentences): 'Voice notes over 45 seconds should be illegal.'" },
    { category: 'Hot Take', setup: "Drop your opening take (1–2 crisp sentences): 'Brunch is just paying double for eggs you could make in pajamas.'" },
    { category: 'Hot Take', setup: "Drop your opening take (1–2 crisp sentences): 'People who clap when the plane lands should have to deplane last.'" },
    { category: 'Hot Take', setup: "Drop your opening take (1–2 crisp sentences): 'Group chats with more than 6 people are basically unpaid part-time jobs.'" }
  ],
  dropInFallback: [
    {
      category: 'The Drop-In',
      setup: "Small talk cue: Someone mentions they're exhausted from trying to get back into a routine. Bridge naturally into a quick story or recent takeaway.",
      targetTitle: 'Any personal story or takeaway'
    },
    {
      category: 'The Drop-In',
      setup: "Small talk cue: Someone complains that everything feels overpriced lately. Bridge naturally into an interesting observation or note.",
      targetTitle: 'An observation or podcast note'
    }
  ],
  rally: [
    { setup: "At a dinner party, someone says: 'I don't really watch TV, I prefer reading.'" },
    { setup: "They say: 'My brother just got into ultramarathons and it's his entire personality now.'" },
    { setup: "Someone asks: 'So what do you actually do all day at work?'" },
    { setup: "They say: 'I'm trying to cut back on coffee, so I'm currently running on pure spite.'" },
    { setup: "A mate says: 'I've decided this is the year I become a morning person.' (It is currently 11:30 AM.)" }
  ],
  rapid: [
    { setup: 'Overrated everyday object?' },
    { setup: 'Worst thing to hear from a pilot?' },
    { setup: "Petty hill you'll gladly die on?" },
    { setup: 'Sign someone has their life completely together?' },
    { setup: 'Worst possible first-date activity?' },
    { setup: "Something that feels illegal but isn't?" },
    { setup: 'Best excuse for leaving a party early?' },
    { setup: 'Most chaotic thing to bring to a potluck?' },
    { setup: 'Worst superpower that sounds cool at first?' },
    { setup: 'Thing people pretend to enjoy more than they actually do?' },
    { setup: 'Most suspicious item to buy at 2 AM?' },
    { setup: 'Unspoken rule everyone breaks anyway?' }
  ]
};

export const RESCUE_DRAWER = [
  {
    situation: 'Forgot Someone’s Name',
    lines: [
      "I'm blanking on your name—hit me with it again so I actually lock it in.",
      'Introduce them to a friend next to you so they say their own name.',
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
      'Alright, that sounded way better in my head.',
      'Not my finest work—moving on.'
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


export const STORY_WORKSHOP_GUIDE = [
  {
    id: 'start_late',
    title: 'Start Late, Leave Early',
    rule: 'Skip the calendar, parking lot, and backstory. Drop the table straight into the friction.',
    flat: '"So last Tuesday I had to run to the hardware store because my sink was leaking, and traffic on Main was awful, and I finally found a spot..."',
    sharp: '"I\'m standing in the plumbing aisle holding two identical pipes, and a 70-year-old guy in overalls looks at me and says, \'You\'re about to flood your kitchen.\'"',
    check: 'Cut your first two sentences. Does the story still make sense? Usually it\'s twice as good.'
  },
  {
    id: 'five_sec_shift',
    title: 'Find the 5-Second Shift',
    rule: 'Everyday stories don\'t need Hollywood plots—just one clear moment where an expectation flipped.',
    flat: '"We went to a new Italian place, the food was really good, our waiter was super funny, and we stayed for two hours."',
    sharp: '"I ordered in terrible Italian to impress the waiter, and he paused, smiled, and said in a thick Boston accent, \'Buddy, I\'m from Quincy.\'"',
    check: 'Finish this sentence in your head: "I expected ___, and instead ___."'
  },
  {
    id: 'specific_detail',
    title: 'Trade Adjectives for One Specific Detail',
    rule: 'Words like "crazy", "awkward", or "hilarious" tell people how to feel. One sharp visual or quote makes them feel it.',
    flat: '"My neighbor was being super passive-aggressive and weird about my trash cans."',
    sharp: '"He printed a laminated diagram of the curb—with a compass rose—and taped it to my bin."',
    check: 'Spot any generic adjective ("weird", "huge", "annoying") and swap it for one concrete object or exact quote.'
  },
  {
    id: 'land_button',
    title: 'Land on the Button',
    rule: 'Stop talking the instant the sharpest line or image lands. Never deflate a good ending with "so yeah, it was pretty wild."',
    flat: '"...so he walked out with the wrong dog. Yeah, it was super funny, we ended up getting it sorted out like ten minutes later anyway."',
    sharp: '"...and he got all the way to the parking lot before realizing his golden retriever was now a pug."',
    check: 'Say your last sentence out loud, then literally close your mouth and let the silence do the work.'
  }
];

