import type { HumanizationMode } from './types.js';

export interface SamplePreset {
  id: string;
  label: string;
  recommendedMode: HumanizationMode;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'news',
    label: 'News Article',
    recommendedMode: 'news',
    text: `In a significant development for regional transit, city officials unveiled a $420 million rail expansion plan on Tuesday, marking a major milestone in urban mobility. Moreover, the initiative is poised to serve 85,000 daily commuters across 12 neighborhoods, underscoring the administration's commitment to sustainable infrastructure.

According to Mayor Elena Brooks, construction will begin in October 2026, with completion slated for 2029. "Residents on the east side have waited two decades for reliable service," Brooks said during a press briefing. However, critics raised concerns about rising material costs, leaving final budget approvals uncertain as council hearings continue.`,
  },
  {
    id: 'business',
    label: 'Business Memo',
    recommendedMode: 'professional',
    text: `In today's fast-paced digital landscape, organizations must delve into innovative strategies to navigate the complexities of remote collaboration. Moreover, it is important to note that fostering a sense of alignment across distributed teams plays a pivotal role in driving productivity.

Additionally, our Q3 pilot program demonstrated a 24% reduction in meeting overhead across 140 employees. Furthermore, leveraging asynchronous updates allows stakeholders to unlock the full potential of deep work while maintaining transparent communication.`,
  },
  {
    id: 'academic',
    label: 'Academic Draft',
    recommendedMode: 'academic',
    text: `Urban heat islands represent a comprehensive challenge for contemporary municipal planning. It is worth noting that dense concrete infrastructure absorbs solar radiation, which underscores the importance of integrating vegetative cover into city centers (Garcia & Patel, 2023).

Furthermore, empirical measurements conducted across 18 metropolitan corridors in 2024 revealed an average surface temperature reduction of 3.4°C where tree canopy exceeded 35%. In conclusion, green infrastructure serves as a testament to sustainable urban adaptation.`,
  },
  {
    id: 'blog',
    label: 'Casual / Blog',
    recommendedMode: 'conversational',
    text: `Learning a new language can feel like embarking on a daunting journey. However, it is important to note that consistency is truly a game-changer when building long-term fluency.

Moreover, dedicating just 15 minutes per day to active listening can significantly accelerate vocabulary retention. At the end of the day, embracing small daily habits creates a rich tapestry of steady progress.`,
  },
  {
    id: 'newsroom',
    label: 'LifeInvader Draft',
    recommendedMode: 'news',
    text: `In today's fast-paced Los Santos landscape, local businesses along Hawick Avenue play a pivotal role in fostering a sense of community engagement. Moreover, it is important to note that Vinylism Record Store serves as a testament to neighborhood culture.

Additionally, observers noted organized vinyl racks and listening stations inside the storefront during afternoon hours. Furthermore, patrons can explore curated collections without navigating the complexities of online retail.

It is worth noting that foot traffic remained steady throughout the commercial corridor as commuters paused along the sidewalk. In conclusion, this vibrant tapestry of local retail underscores the importance of neighborhood storefronts.

Finally, LifeInvader News will continue monitoring developments across Hawick as additional verified details become available to citizens.`,
  },
];
