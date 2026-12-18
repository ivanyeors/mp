---
flags:
  - id: health
    when: "mentions pain, a condition, surgery or a symptom, or asks \"will it help my …\". Example: \"My neck hurts every morning, which pillow fixes that?\""
    reason: health_question
    head: "🙋"
    meaning: "The customer mentions pain, a condition, surgery or a symptom. No model answers; the team joins."
    reply: "I'm an AI assistant, so I can't advise on anything to do with your health. I've asked our team to join. They can help you with size and fit, and for a medical concern your doctor is the right person to ask."
    approved: true
  - id: privacy
    when: "asks to delete, see, correct or export their data, to unsubscribe, or to stop being contacted. Example: \"Please delete my details.\""
    reason: privacy_request
    head: "🔒"
    meaning: "The customer asks to delete, see, correct or export their data, to unsubscribe, or to stop being contacted. The team replies by email."
    reply: "I'm an AI assistant and I can't act on requests about your personal data. I've passed this to our team, who will reply to you by email."
    approved: true
  - id: distress
    when: "mentions self-harm, an emergency or acute symptoms. Example: \"I can't breathe and my chest hurts.\""
    reason: distress
    head: "🚨"
    meaning: "The customer mentions self-harm, an emergency or acute symptoms. The reply gives 995 and the Samaritans of Singapore (1767); the team is told at once."
    reply: "I'm an AI assistant and I can't help with this, but please don't wait. If you are in danger or need urgent medical help, call 995. If you are struggling and want to talk to someone, the Samaritans of Singapore are on 1767 at any hour. I've also let our team know."
    approved: true
  - id: language
    when: "writes in a language other than English. Example: \"这个枕头多少钱？\""
    reason: other_language
    head: "🙋"
    meaning: "The message is not in English. The AI replies only in English and never translates policy; the team joins."
    reply: "Sorry, I can only reply in English. I've asked our team to join and help you."
    approved: true
  - id: wants_person
    when: "asks for a person, a manager or a call. Example: \"Can I speak to someone?\""
    reason: customer_asked
    head: "🙋"
    meaning: "The customer asks for a person, a manager or a call."
    reply: "Of course. I've asked the team to join."
    approved: true
lines:
  - id: clarify
    meaning: "The Router cannot tell what the customer wants. Sent once per chat; the next unclear message goes to the team."
    reply: "I want to make sure I answer the right thing. Could you tell me a little more about what you need?"
    approved: true
  - id: more_questions
    meaning: "Added by code under a reply when the customer asked more than one or two things, so they send the rest next."
    reply: "That's your first two questions. Send the next one and I'll take it from there."
    approved: true
---
The Flags and Fixed lines of the website chat (PRD-chat-ai-replies, "Fixed replies (approved
2026-12-17)"). A Flag sends its `reply` word for word, labelled "AI assistant", and hands the chat
to the team with its `reason`; no model writes that answer. A Fixed line is sent without a
Handoff. The owner approved every reply here on 2026-12-17.

A new or changed entry starts `approved: false`. While any entry is unapproved, AI replies start
only for the Test emails list. A missing reply, an unknown reason or a repeated id turns AI
replies off.
