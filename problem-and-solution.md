### Team: ACKOHOLICS *Akshati Chauhan, Tanmay Vatsa, Adithya Meroji, Archana Kumari, Avanindhra Jha*

## 1. The problem

Akshati, 29, cracks her rear bumper reversing out of her Bangalore apartment. To claim, the ACKO app takes her through about 15 screens and 20+ inputs: her car, her RC, her address, a description typed in English, then the same story again one question at a time. ACKO already knows much of this. Halfway through, she gives up and calls support, and an agent retypes it all for her.

## 2. Evidence that the problem is real

From July to September 2026, CX agents in ACKO registered about 870 claims a month: 6.2% of roughly 13,925. Even after we send a link to finish online, 6 in 10 are still filed by an agent. Every claim, quick settlement included, then waits for a physical survey. Our designs plan for no slots for up to 2 weeks. Quick settlement also asks customers to grade their own damage.

## **3. The big idea**

We let car owners file a claim in three steps: say what happened, record a guided video, confirm. AI turns those two clips into a complete claim, so nobody fills a form. For minor damage, ACKO pays the repair amount upfront after a video survey, not a visit.

***How AI does the filing** (a person still approves every payout):*

**Listens:** turns a voice note in any Indian language into the claim's answers (what, when, who drove, injuries) and asks only what's missing.

**Looks:** reads the guided video for damaged parts, severity and a repair estimate, and checks it was filmed live, on this car.

**Fills:** adds what ACKO already knows from her policy and records, and drafts the whole claim for one tap to confirm.

**Routes:** sends low-risk minor claims to a video survey and quick settlement, and the rest to a surveyor.

## 4. Show it

<img src="media/image1.png" style="width:7.21301in;height:2.14441in" alt="storyboard · before, ACKO steps in, after" />

How 20+ inputs become three steps: the claim is drafted first, and the customer only corrects what's wrong.

| Today's flow asks for                                      | **Instead AI gets it from**                                        |
|------------------------------------------------------------|--------------------------------------------------------------------|
| Which car the claim is for                                 | Pre-selected from her policy, or picked up from the voice note     |
| RC upload                                                  | Her policy and vehicle record                                      |
| DL upload                                                  | DigiLocker, with her consent                                       |
| What, when, who drove, injuries                            | Her voice note                                                     |
| Damaged parts, drivable or tow                             | Voice note plus guided video                                       |
| Survey address (4 screens)                                 | Phone location or home address on file                             |
| Garage and survey slot                                     | Pre-picked nearest network garage; a survey slot only if needed    |
| Out-of-pocket cost                                         | Worked out from her policy and the damaged parts                   |
| Physical survey visit                                      | Minor damage: AI assesses the video, a surveyor signs off remotely |
| Quick settlement checklists (surface vs structural damage) | AI grades the damage from the video                                |
| Quick settlement amount, after a survey                    | AI estimate from the video, signed off remotely, paid upfront      |

## 

## 5. Why it matters to ACKO, and why now

This moves three numbers. If half of today's 870 agent-filed claims a month are self-filed, that's 435 fewer agent calls monthly. Every minor claim surveyed by video saves a survey visit. And quick settlement pays out the same day, so more customers pick it over garage repair.

***Why now?***  
AI handles Indian-language voice and video well, and our new claim designs already read descriptions to pre-fill answers.

## 

## 6. What might kill it

Leap of faith: a guided video is good enough to grade and price minor damage. We tier the survey rather than skip it. Low-risk minor claims get a video survey that a person reviews. Claims with any risk flag get a live video call with a surveyor, and large or structural damage still gets a physical survey visit.

To prevent fraud, the video is recorded live in the app with the location, number plate and chassis number captured, and a sample of claims is audited.

Compliance check: yes. Losses under ₹50,000 don't legally need a registered surveyor, but compliance should review remote surveys and cash payouts on video.
