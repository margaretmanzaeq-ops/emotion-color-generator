# Reading notes: layered emotion classification

Purpose: extract the structure behind layered / hierarchical emotion classification and prepare a rigorous basis for later visual and mini-app design.

## 1. What the literature converges on

There is no single canonical "emotion iceberg" in the literature. The stronger finding is that emotion concepts can be organized through several complementary structures:

1. A lexical/prototype hierarchy: broad affect -> everyday emotion families -> more nuanced emotion words.
2. An appraisal or meaning structure: emotion labels point to deeper evaluations of events, agents, goals, responsibility, loss, threat, and coping.
3. A biological/process hierarchy: primary affective systems -> learning and conditioning -> reflective awareness and narrative.
4. A high-dimensional semantic space: many fine-grained emotion labels have fuzzy boundaries and continuous gradients rather than clean boxes.

For the user's project, the best foundation is not "top emotions are superficial and bottom emotions are real." A better reading is: surface labels are entry points; deeper layers add precision about family, nuance, appraisal, need, and possible response.

## 2. Core hierarchy papers

### Shaver et al. (1987)

Most important source for the basic structure.

Key contribution:
- Emotion knowledge is represented as an abstract-to-concrete hierarchy.
- The middle/basic level contains everyday useful emotion families: love, joy, anger, sadness, fear, and possibly surprise.
- Above that, the most meaningful broad distinction is positive vs. negative emotion.
- Below that are subordinate categories, such as affection/lust/longing under love, cheerfulness/contentment/pride/relief under joy, irritation/rage/disgust/envy under anger, suffering/disappointment/shame/sympathy under sadness, and horror/nervousness under fear.
- Emotion categories are fuzzy. Subordinate categories can blend across families, such as jealousy or longing.
- Prototypes are not just word lists. They are episode scripts: antecedent appraisal, bodily response, expression, action tendency, self-control, and coping.

Project implication:
- Use basic emotion families as navigation anchors, not as final answers.
- Let a user start with "angry/sad/anxious/happy" and then refine toward subordinate terms and situation meaning.

### Storm & Storm (1987)

Key contribution:
- Builds a hierarchical taxonomy of English emotion terms using hierarchical clustering plus semantic judgment.
- The taxonomy represents relations among terms rather than claiming a direct taxonomy of biological emotions.
- It has three represented levels and major clusters, including negative regions around shame/sadness/pain, anxiety/fear, anger/hostility/disgust, and positive regions around love/liking/contentment/happiness.
- It explicitly shows that broad dimensions such as valence are useful but lose distinctions among emotion families.

Project implication:
- A user-facing emotion map should preserve both broad grouping and fine distinctions.
- Negative emotion needs more granularity than a single "bad" bucket.

### Laros & Steenkamp (2005)

Most directly reusable three-level model.

Key contribution:
- Proposes a three-level hierarchy:
  - Superordinate level: positive affect and negative affect.
  - Basic level: four positive emotions and four negative emotions.
  - Subordinate level: specific emotions.
- Positive basic emotions: contentment, happiness, love, pride.
- Negative basic emotions: sadness, fear, anger, shame.
- Shows that measuring only positive/negative affect loses useful distinctions available at the basic level.

Project implication:
- This is the cleanest structure for a first visual model.
- Compared with Shaver, it adds shame as a basic negative family, which is useful for emotional awareness work.

## 3. Appraisal and deeper meaning

### Ortony, Clore, & Collins (1988), OCC model

Key contribution:
- Emotions are organized by what the person is reacting to:
  - Events evaluated relative to goals.
  - Agents/actions evaluated relative to standards.
  - Objects evaluated relative to tastes or liking.
- This produces major emotion groups: well-being emotions, prospect-based emotions, fortunes-of-others emotions, attribution emotions, attraction emotions, and compounds.
- The same external situation can produce different emotions depending on construal: what goal, standard, or object-quality is salient.

Project implication:
- The mini-app should not only ask "what emotion?" but also "what did this situation mean to you?"
- Three practical prompts can be derived:
  - Did something happen that helped or blocked what you wanted?
  - Did someone, including yourself, do something you judge as right/wrong?
  - Is there something or someone you are drawn to or repelled by?

### Smith & Lazarus (1993)

Key contribution:
- Appraisal is decomposed into primary and secondary components:
  - Primary: motivational relevance, motivational congruence/incongruence.
  - Secondary: accountability, problem-focused coping potential, emotion-focused coping potential, future expectancy.
- Core relational themes summarize emotion meaning:
  - Anger: other-blame.
  - Guilt: self-blame.
  - Fear/anxiety: danger or threat.
  - Sadness: irrevocable loss / loss and helplessness.
- The study supports the appraisal model strongly for anger, guilt, and fear/anxiety; sadness is harder to differentiate cleanly and may include several states.

Project implication:
- Below a selected label, the app can infer or ask about a relational theme:
  - "Is this about someone else's responsibility?"
  - "Is this about your own responsibility?"
  - "Is this about threat or uncertainty?"
  - "Is this about loss or helplessness?"

### Ortony, Clore, & Foss (1987)

Key contribution:
- Not every affective word is an emotion word.
- Good emotion terms tend to refer to internal, mental states with affect as the dominant focus.
- Some terms are more bodily, behavioral, cognitive, dispositional, or external-condition words.

Project implication:
- The app's dictionary should distinguish emotion labels from related context labels:
  - Emotion: afraid, angry, ashamed, relieved.
  - Cognitive frame: pessimistic, doubtful.
  - Bodily/energy state: tired, tense.
  - External/social condition: abandoned, rejected.
- But all can still be useful for awareness if tagged by type.

## 4. Biological and evolutionary layers

### Panksepp (2010)

Key contribution:
- Proposes primary-process emotional systems in subcortical mammalian brain systems, then secondary learning, then tertiary awareness/cognition.
- Seven primary systems are SEEKING, RAGE, FEAR, LUST, CARE, GRIEF/PANIC, and PLAY.
- Important for "deep layer" thinking, but should not be mapped too literally to everyday words.

Project implication:
- Useful as a conceptual bottom layer: some emotions point to action systems like seeking, protection, attachment, separation distress, or play.
- For a public-facing app, translate this gently: drive/approach, protection, boundary defense, bonding, loss, play/restoration.

### Plutchik (1980)

Key contribution:
- Offers eight basic emotions tied to adaptive functions:
  - fear/protection, anger/destruction, joy/reproduction or gain, sadness/reintegration, acceptance/affiliation, disgust/rejection, anticipation/exploration, surprise/orientation.
- Emotions can be considered basic forms and blends/derivatives.

Project implication:
- Plutchik is useful for visual explanation and adaptive-action framing.
- It is less directly "iceberg-like" than Shaver/Laros, but helpful for turning emotion into "what function is this serving?"

## 5. Fine-grained categories and product labels

### Cowen & Keltner (2017)

Key contribution:
- Finds 27 distinct reported emotion categories, linked by smooth gradients.
- Categories are not clean islands. Examples include gradients from anxiety to fear to horror to disgust, and from calmness to aesthetic appreciation to awe.
- Categories often explain reported experience better than only valence/arousal, but dimensions still help explain gradients.

Project implication:
- The visualization should avoid rigid boxes only.
- A good product can combine category selection with intensity/valence gradients.

### Demszky et al. (2020), GoEmotions

Key contribution:
- Provides a practical 27-emotion + neutral taxonomy for text data.
- Includes labels such as admiration, amusement, anger, annoyance, approval, caring, confusion, curiosity, desire, disappointment, disapproval, disgust, embarrassment, excitement, fear, gratitude, grief, joy, love, nervousness, optimism, pride, realization, relief, remorse, sadness, surprise.
- Provides mappings to coarser Ekman-style labels.

Project implication:
- Very useful for app vocabulary, journaling tags, and possible text classification.
- Some labels are harder to detect reliably, but the label set is product-friendly.

### Zupan, Dempsey, & Hartwell (2023)

Key contribution:
- Response options shape how people categorize emotion words.
- If people only get a small forced-choice set, many nuanced words collapse into broad categories.
- Adding complex and lower-intensity response options gives a more nuanced picture.

Project implication:
- Do not force users into only "happy/sad/angry/fearful."
- Offer a quick mode and an expanded mode.
- Include low-intensity options such as contentment, worry/anxiety, irritation, relief, pride.

### Thomson & Crocker (2013)

Key contribution:
- Builds a data-driven classification of feelings, broader than strict emotion.
- Starts from hundreds of feeling terms, then derives clusters and a 59-term lexicon.
- Useful distinction: feelings include emotions, moods, bodily tone, and broader subjective affect.

Project implication:
- A real awareness app should allow "feeling states" beyond textbook emotions: tired, numb, detached, calm, overwhelmed.
- These states may be crucial for users even if they are not clean emotion words.

## 6. A provisional structure for this project

This is not yet the final product model. It is a research-grounded working structure:

### Layer A: Global tone

What is the broad affective field?

- Positive / negative / mixed / neutral.
- Energy or activation: low, medium, high.
- Clarity: clear, mixed, vague, numb.

Sources: Laros & Steenkamp; Cowen & Keltner; Thomson & Crocker.

### Layer B: Emotion family

Which family is closest?

- Joy/contentment.
- Love/connection.
- Pride/agency.
- Anger/boundary.
- Fear/anxiety/threat.
- Sadness/loss.
- Shame/guilt/self-evaluation.
- Disgust/rejection.
- Surprise/realization.

Sources: Shaver et al.; Storm & Storm; Laros & Steenkamp; Plutchik; GoEmotions.

### Layer C: Nuanced label

What more specific word fits?

Examples:
- Anger family: irritation, frustration, rage, resentment, disgust, envy.
- Sadness family: grief, disappointment, loneliness, hurt, shame-adjacent sadness.
- Fear family: worry, nervousness, panic, horror, uncertainty.
- Joy family: relief, contentment, excitement, gratitude, pride.

Sources: Shaver et al.; Storm & Storm; GoEmotions; Cowen & Keltner; Zupan et al.

### Layer D: Appraisal / meaning

What is this emotion saying about the situation?

- Goal helped or blocked.
- Threat or uncertainty.
- Loss or helplessness.
- Other-blame.
- Self-blame.
- Standard violated.
- Need for closeness, recognition, safety, rest, or autonomy.

Sources: OCC; Smith & Lazarus.

### Layer E: Action tendency / care direction

What does the emotion prepare the person to do, and what response might be wise?

- Protect: pause, seek safety, reduce threat.
- Restore boundary: express anger as a request or limit.
- Repair: apologize, make amends, clarify responsibility.
- Grieve: acknowledge loss, seek support, stop forcing action.
- Connect: reach out, name longing, ask for contact.
- Recover: rest, play, seek vitality.

Sources: Shaver et al.; Plutchik; Panksepp; Smith & Lazarus.

## 7. Design cautions from the literature

- Do not present the deeper layer as "the true emotion" and the surface layer as fake.
- Do not use a rigid tree only; boundaries are fuzzy and some emotions blend.
- Do not collapse negative emotion into one bucket. Shame, guilt, fear, sadness, anger, and disgust need separation.
- Do not ask only for emotion words. Ask about situations, meanings, responsibility, loss, threat, and coping.
- Do not overclaim neuroscience. Panksepp supports a process-layer metaphor, but everyday emotion labels should not be mapped one-to-one onto brain systems.

## 8. Next synthesis task

The next step should be to produce one of two artifacts:

1. A visual "emotion layer map" for social-media explanation.
2. A product taxonomy and interaction flow for the mini-app.

Both should use the same underlying model, but the visual version can be poetic and simple, while the app version needs precise labels, prompts, and data structure.
