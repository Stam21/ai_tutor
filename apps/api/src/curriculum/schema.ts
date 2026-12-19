import { relations } from 'drizzle-orm';
import { integer, pgSchema, primaryKey, serial, text } from 'drizzle-orm/pg-core';

// Each module owns its own Postgres schema (architecture §1).
export const curriculum = pgSchema('curriculum');

export const schoolType = curriculum.table('school_type', {
  id: text('id').primaryKey(), // e.g. GEL
  name: text('name').notNull(),
});

export const schoolClass = curriculum.table('class', {
  id: serial('id').primaryKey(),
  schoolTypeId: text('school_type_id')
    .notNull()
    .references(() => schoolType.id),
  code: text('code').notNull(), // A | B | C
  name: text('name').notNull(),
});

// One row per subject; class membership is subject.class_id (one class per subject); group membership lives in group_subject.
export const subject = curriculum.table('subject', {
  id: serial('id').primaryKey(),
  classId: integer('class_id')
    .notNull()
    .references(() => schoolClass.id),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
});

export const orientationGroup = curriculum.table('orientation_group', {
  id: serial('id').primaryKey(),
  classId: integer('class_id')
    .notNull()
    .references(() => schoolClass.id),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
});

export const groupSubject = curriculum.table(
  'group_subject',
  {
    groupId: integer('group_id')
      .notNull()
      .references(() => orientationGroup.id),
    subjectId: integer('subject_id')
      .notNull()
      .references(() => subject.id),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.subjectId] })],
);

export const book = curriculum.table('book', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subject.id),
  title: text('title').notNull(),
});

export const chapter = curriculum.table('chapter', {
  id: serial('id').primaryKey(),
  bookId: integer('book_id')
    .notNull()
    .references(() => book.id),
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
});

export const section = curriculum.table('section', {
  id: serial('id').primaryKey(),
  chapterId: integer('chapter_id')
    .notNull()
    .references(() => chapter.id),
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
});

export const topic = curriculum.table('topic', {
  id: serial('id').primaryKey(),
  sectionId: integer('section_id')
    .notNull()
    .references(() => section.id),
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
});

export const learningObjective = curriculum.table('learning_objective', {
  id: serial('id').primaryKey(),
  topicId: integer('topic_id')
    .notNull()
    .references(() => topic.id),
  description: text('description').notNull(),
});

export const objectivePrerequisite = curriculum.table(
  'objective_prerequisite',
  {
    objectiveId: integer('objective_id')
      .notNull()
      .references(() => learningObjective.id),
    prerequisiteId: integer('prerequisite_id')
      .notNull()
      .references(() => learningObjective.id),
  },
  (t) => [primaryKey({ columns: [t.objectiveId, t.prerequisiteId] })],
);

export const syllabusVersion = curriculum.table('syllabus_version', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subject.id),
  examYear: integer('exam_year').notNull(),
});

export const syllabusObjective = curriculum.table(
  'syllabus_objective',
  {
    syllabusVersionId: integer('syllabus_version_id')
      .notNull()
      .references(() => syllabusVersion.id),
    objectiveId: integer('objective_id')
      .notNull()
      .references(() => learningObjective.id),
  },
  (t) => [primaryKey({ columns: [t.syllabusVersionId, t.objectiveId] })],
);

export const subjectRelations = relations(subject, ({ many }) => ({ books: many(book) }));
export const bookRelations = relations(book, ({ one, many }) => ({
  subject: one(subject, { fields: [book.subjectId], references: [subject.id] }),
  chapters: many(chapter),
}));
export const chapterRelations = relations(chapter, ({ one, many }) => ({
  book: one(book, { fields: [chapter.bookId], references: [book.id] }),
  sections: many(section),
}));
export const sectionRelations = relations(section, ({ one, many }) => ({
  chapter: one(chapter, { fields: [section.chapterId], references: [chapter.id] }),
  topics: many(topic),
}));
export const topicRelations = relations(topic, ({ one, many }) => ({
  section: one(section, { fields: [topic.sectionId], references: [section.id] }),
  objectives: many(learningObjective),
}));
export const learningObjectiveRelations = relations(learningObjective, ({ one }) => ({
  topic: one(topic, { fields: [learningObjective.topicId], references: [topic.id] }),
}));
