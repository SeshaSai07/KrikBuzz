import storyCelebration from '../assets/images/story_india_celebration_1798088559702.jpg';
import storyBattingSix from '../assets/images/story_batting_six_1798088559019.jpg';
import actionBowlerStumps from '../assets/images/action_bowler_stumps_1798088866049.jpg';
import actionCrowdFlags from '../assets/images/action_crowd_flags_1798088865772.jpg';
import actionFielderDive from '../assets/images/action_fielder_dive_1798088866692.jpg';

export const LIVE_MOMENT_PHOTOS = {
  celebration: storyCelebration,
  six: storyBattingSix,
  wicket: actionBowlerStumps,
  crowd: actionCrowdFlags,
  fielding: actionFielderDive,
};

export const TEAM_NAMES = {
  IND: 'India',
  AUS: 'Australia',
  ENG: 'England',
  PAK: 'Pakistan',
  NZ: 'New Zealand',
  SA: 'South Africa',
  BAN: 'Bangladesh',
  SL: 'Sri Lanka',
  AFG: 'Afghanistan',
  WI: 'West Indies',
};

/**
 * Showcase fixtures displayed in the Match Carousel alongside the live backend "demo" match.
 * Only cards with isBackendLive: true connect directly to live backend WebSocket/REST streams.
 */
export const SHOWCASE_FIXTURES = [
  {
    id: 'fixture-eng-pak',
    series: '3rd T20I · Bilateral Series',
    teamA: 'ENG',
    teamB: 'PAK',
    statusLabel: 'RECENT',
    scoreA: '184/6',
    oversA: '20.0',
    scoreB: '176/9',
    oversB: '20.0',
    note: 'ENG won by 8 runs',
    venue: 'Lord’s, London',
    date: 'Completed',
    format: 'T20I',
    isBackendLive: false,
  },
  {
    id: 'fixture-nz-sa',
    series: '2nd ODI · Tri-Nation Warmup',
    teamA: 'NZ',
    teamB: 'SA',
    statusLabel: 'UPCOMING',
    scoreA: '—',
    oversA: '',
    scoreB: '—',
    oversB: '',
    note: 'Starts today · 07:30 PM IST',
    venue: 'Eden Park, Auckland',
    date: 'Today',
    format: 'ODI',
    isBackendLive: false,
  },
  {
    id: 'fixture-sl-ban',
    series: '1st T20I · South Asia Cup',
    teamA: 'SL',
    teamB: 'BAN',
    statusLabel: 'UPCOMING',
    scoreA: '—',
    oversA: '',
    scoreB: '—',
    oversB: '',
    note: 'Tomorrow · 06:00 PM IST',
    venue: 'R. Premadasa, Colombo',
    date: 'Tomorrow',
    format: 'T20I',
    isBackendLive: false,
  },
  {
    id: 'fixture-wi-afg',
    series: '2nd T20I · Champions Series',
    teamA: 'WI',
    teamB: 'AFG',
    statusLabel: 'RECENT',
    scoreA: '168/7',
    oversA: '20.0',
    scoreB: '171/4',
    oversB: '18.5',
    note: 'AFG won by 6 wickets',
    venue: 'Kensington Oval, Barbados',
    date: 'Yesterday',
    format: 'T20I',
    isBackendLive: false,
  },
];

export const EDITORIAL_ARTICLES = [
  {
    id: 'art-powerplay-battle',
    category: 'Match Analysis',
    title: 'Inside the Powerplay: Why Aggressive Opening Sets the Tempo in Modern T20s',
    excerpt:
      'Early boundary intent and strike rotation across the first six overs are redefining par scores across international venues.',
    author: 'Rohan Deshmukh',
    published: 'Just now',
    readTime: '4 min read',
    image: storyCelebration,
    artwork: 'pitch_radar',
    pullQuote:
      'Teams clearing 54+ runs in the powerplay with one wicket or fewer have dominated modern bilateral T20 series.',
    teams: ['IND', 'AUS'],
    body: [
      'Across the opening six overs, modern T20 sides no longer treat the first twelve balls as sighters. With only two fielders allowed outside the thirty-yard circle, batters are targeting mid-off and square boundaries immediately.',
      'Fielding captains have responded by mixing hard lengths with slower cutters as early as the third over. Bowling units that limit freebies—wides and no-balls—reliably keep attacking sides inside manageable run-rate corridors.',
      'In the live demo match between India and Australia, every dot ball builds pressure directly into the over-prediction buckets, making the 6-to-10 run corridor the most contested battleground of the innings.',
    ],
  },
  {
    id: 'art-death-over-hitting',
    category: 'Feature Blog',
    title: 'Chasing Under Lights: Anatomy of a Clean Lofted Cover Drive',
    excerpt:
      'Breaking down head position, bat swing arc, and boundary timing when batters take on seamers in twilight conditions.',
    author: 'Meera Nair',
    published: '18 min ago',
    readTime: '5 min read',
    image: storyBattingSix,
    artwork: 'wagon_wheel',
    pullQuote:
      'Late contact directly under the eyes turns even a 140 km/h back-of-a-length delivery into six over wide long-off.',
    teams: ['IND', 'AUS'],
    body: [
      'When stadium floodlights kick in during twilight transitions, batters gain sharper contrast on white seam leather just as the ball begins to skid gently onto the bat.',
      'Watch the front shoulder on high-scoring overs: the best finishers stay side-on through impact, allowing full extension through the ball rather than pulling across the line early.',
      'For bowlers defending tight margins, varying pace into the pitch and keeping yorkers tucked tight outside off stump remains the highest-percentage escape route.',
    ],
  },
  {
    id: 'art-seam-movement',
    category: 'Tactical Brief',
    title: 'Seam vs Cutter: How Pace Units Control Run Rates Between Overs 7 and 15',
    excerpt:
      'Middle-overs squeeze tactics explain why dot-ball streaks matter just as much as breakthroughs on batting-friendly tracks.',
    author: 'Callum Reid',
    published: '1 hr ago',
    readTime: '3 min read',
    image: actionBowlerStumps,
    artwork: 'seam_analysis',
    pullQuote:
      'Stacking three consecutive dots in the middle overs forces high-risk lofted shots across the longest boundary pockets.',
    teams: ['ENG', 'PAK'],
    body: [
      'With five fielders pushed back to the rope after the sixth over, captains trade raw swing for hard-to-hit lengths and deceptive changes of pace.',
      'Fast bowlers targeting the top of off stump with scrambled seam consistently restrict scoring corridors to single-run nudges while creating run-out tension at the non-striker’s end.',
      'Analysing live ball-by-ball streaks reveals the exact moments momentum flips—usually when an over opens with a boundary or a stray wide relieves accumulated pressure.',
    ],
  },
  {
    id: 'art-wagon-wheel-patterns',
    category: 'Match Analysis',
    title: 'Boundary Patrol: Diving Stops & Field Placement That Save Crucial Runs',
    excerpt:
      'How athletic outfielding near the rope turns guaranteed fours into hard-earned twos in high-scoring T20 chases.',
    author: 'Tariq Mahmood',
    published: '2 hrs ago',
    readTime: '4 min read',
    image: actionFielderDive,
    artwork: 'wagon_wheel',
    pullQuote:
      'Saving even twelve runs inside the rope swings close T20 finishes faster than a late boundary cameo.',
    teams: ['SL', 'BAN'],
    body: [
      'Modern fielding units position their fastest sprinters across wide long-on, deep mid-wicket, and backward point to cut down angular boundary chases.',
      'Watch how sharp relay throws keep batters honest on the second run while creating wicket pressure at the non-striker’s end.',
      'Use the Ask the Match panel during live play to query boundary counts, top scorers, and current economy rates backed strictly by recorded deliveries.',
    ],
  },
  {
    id: 'art-series-preview',
    category: 'Series Preview',
    title: 'Packed Stands & Global T20 Calendar: Key Bilateral Clashes to Follow',
    excerpt:
      'From electric evening crowds to bilateral tours across continents, here is what brings stadiums to life this season.',
    author: 'Hannah Brooks',
    published: '4 hrs ago',
    readTime: '6 min read',
    image: actionCrowdFlags,
    artwork: 'pitch_radar',
    pullQuote:
      'Depth in all-round bowling options separates series winners from teams relying solely on top-order fireworks.',
    teams: ['NZ', 'SA'],
    body: [
      'With back-to-back bilateral tours bridging continents, squad rotation is giving emerging seamers and middle-order finishers vital international overs under pressure.',
      'Sides that balance aggressive powerplay openers with reliable five-bowler flexibility continue to edge tight chases decided in the final two overs.',
      'Switch between live and scheduled matches directly from the match carousel at the top of Krikbuzz Live.',
    ],
  },
];

export const ARTICLE_CATEGORIES = [
  'All',
  'Match Analysis',
  'Feature Blog',
  'Tactical Brief',
  'Series Preview',
];
