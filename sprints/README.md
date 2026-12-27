# Panellinies Prep Platform — Plan

A Greek-language learning platform for students in Α', Β' and Γ' Λυκείου (ΓΕΛ first, ΕΠΑΛ later) preparing for the Πανελλαδικές Εξετάσεις.

**Active sprint:** [sprint-10-scale-launch.md](sprint-10-scale-launch.md) (everything that code alone can do is built. The marketplace, the AI explanations and the community are in the app but switched off: they wait for an accountant, an AI provider and moderators. What is open is tracked in Trello)

Task status is tracked in each sprint's `## Task Tracker` section (format in `/CLAUDE.md`).

## Product pillars

| # | Pillar | Sprint(s) |
|---|--------|-----------|
| 1 | **Arena ασκήσεων ("Λυσάρι")**: self-paced practice, interactive solving, step-by-step solutions | 2, 3, 4 |
| 2 | **1v1 Quiz Battles**: real-time duels by subject/chapter, ranking | 5 |
| 3 | **Co-op Escape Room**: 2–4 students solve curriculum puzzles together | 6 |
| 4 | **Community**: profiles, friends, study groups, Q&A threads | 7 |
| 5 | **Marketplace**: teachers sell exercise packs and roadmaps | 8 |
| — | Analytics, recommendations, scale and launch | 9, 10 |

## Files

- [00-architecture.md](00-architecture.md): architecture, tech stack, data and knowledge storage, scaling strategy. **Read this first.**
- [sprint-01-foundation.md](sprint-01-foundation.md): repo, infra, auth, Greek i18n, CI/CD
- [sprint-02-curriculum-knowledge-base.md](sprint-02-curriculum-knowledge-base.md): curriculum taxonomy, exercise model, authoring CMS
- [sprint-03-exercise-arena.md](sprint-03-exercise-arena.md): the Λυσάρι: practice, interactive answers, solutions
- [sprint-04-progress-adaptive.md](sprint-04-progress-adaptive.md): event pipeline, mastery tracking, adaptive practice
- [sprint-05-quiz-battles.md](sprint-05-quiz-battles.md): real-time 1v1 battles, matchmaking, Elo
- [sprint-06-escape-room.md](sprint-06-escape-room.md): co-op escape rooms
- [sprint-07-community.md](sprint-07-community.md): social features and moderation for minors
- [sprint-08-marketplace.md](sprint-08-marketplace.md): teacher storefronts, payments, payouts, Greek invoicing
- [sprint-09-analytics-recommendations.md](sprint-09-analytics-recommendations.md): big-data analytics, dashboards, recommendations, AI hints
- [sprint-10-scale-launch.md](sprint-10-scale-launch.md): load testing, hardening, security review, launch readiness

## Assumptions

- **Audience:** students aged about 15–18, so almost every user is a minor. Πανελλαδικές are taken only in Γ' Λυκείου, so the Γ' exam subjects come first. Α' and Β' students get foundation material and practice for their in-school exams (content roadmap in Sprint 2).
- **Team:** about 4–6 engineers, 1 designer, 1 content lead and paid authors. Sprints last 2 weeks.
- **Design track:** the designer works one sprint ahead (screens for sprint N+1 are designed during sprint N). Every sprint ends with a short usability test with real students.
- **Timeline** (starting December 2026, with a break over Christmas):

  | When | Sprints | Milestone |
  |------|---------|-----------|
  | Dec 2026 – mid Feb 2027 | 1–4 | MVP: Λυσάρι + progress. Closed beta with 2–3 φροντιστήρια |
  | Mar 2027 | — | Open beta of the Λυσάρι for the 2027 revision season |
  | mid Feb – mid May 2027 | 5–10 | Battles, escape rooms, community, marketplace, analytics, hardening |
  | late May – June 2027 | — | Change freeze during the Πανελλαδικές: bug fixes only |
  | Jul – Aug 2027 | — | Content production, native apps, fixes from beta feedback |
  | Sep 2027 | — | Public launch for school year 2027–28 |

- The web app comes first as a responsive PWA. Native apps (Expo) follow in summer 2027 and reuse the same API.
- Every UI string, piece of content and email is in Greek. English is only for the codebase.
- MVP = Sprints 1–4. That alone is a sellable product (Λυσάρι + progress tracking). Everything after is additive.

## Guiding principles

1. **Modular monolith first, services later.** A single deployable with strict module boundaries scales to hundreds of thousands of users. Split out a module only when its load or team requires it. The real-time game server is the one exception and is separate from day 1.
2. **Content is data.** Exercises are structured, versioned JSON with no hard-coded UI. The same exercise then powers the Λυσάρι, battles, escape rooms and the marketplace.
3. **Minors' safety and GDPR are features, not afterthoughts.** Almost every user is under 18. Users under 15 also need parental consent (the age of digital consent in Greece, Ν. 4624/2019); in practice this is mostly Α' Λυκείου students in the autumn. Every purchase by a minor needs a parent.
4. **The exam system is data, not code.** Subjects, orientation groups and the examinable syllabus change by ministerial decision, so they live in tables the content team can update.
