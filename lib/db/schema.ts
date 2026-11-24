import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

export type UserRole = 'learner' | 'tutor' | 'admin'
export type AccountStatus = 'active' | 'suspended' | 'deactivated'
export type SkillCategory =
  | 'academic'
  | 'programming'
  | 'languages'
  | 'communication'
  | 'music'
  | 'sports'
  | 'arts'
  | 'other'

export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    role: text('role').$type<UserRole>().notNull().default('learner'),
    accountStatus: text('account_status')
      .$type<AccountStatus>()
      .notNull()
      .default('active'),
    accountStatusReason: text('account_status_reason'),
  },
  (table) => ({
    singleAdmin: uniqueIndex('profiles_single_admin')
      .on(table.role)
      .where(sql`${table.role} = 'admin'`),
  }),
)

export const learnerProfiles = pgTable('learner_profiles', {
  userId: uuid('userId').primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  city: text('city'),
  learningGoals: text('learningGoals'),
  interests: text('interests').array().notNull().default(sql`'{}'::text[]`),
  preferredMode: text('preferredMode').notNull().default('online'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const tutorProfiles = pgTable('tutor_profiles', {
  userId: uuid('userId').primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  headline: text('headline'),
  bio: text('bio'),
  city: text('city'),
  yearsExperience: integer('yearsExperience').notNull().default(0),
  hourlyFee: numeric('hourlyFee', { precision: 10, scale: 2 }),
  demoFee: numeric('demoFee', { precision: 10, scale: 2 }),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  profilePublished: boolean('profilePublished').notNull().default(false),
  shareContact: boolean('shareContact').notNull().default(false),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const tutorSkills = pgTable(
  'tutor_skills',
  {
    id: text('id').primaryKey(),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').$type<SkillCategory>().notNull(),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
  },
  (table) => ({ nameIndex: index('tutor_skills_name_idx').on(table.name) }),
)

export const tutorCertificates = pgTable(
  'tutor_certificates',
  {
    id: text('id').primaryKey(),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    pathname: text('pathname').notNull().unique(),
    fileName: text('fileName').notNull(),
    contentType: text('contentType').notNull(),
    sizeBytes: integer('sizeBytes').notNull(),
    status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    rejectionReason: text('rejectionReason'),
    reviewedBy: uuid('reviewedBy').references(() => profiles.id, { onDelete: 'set null' }),
    submittedAt: timestamp('submittedAt').notNull().defaultNow(),
    reviewedAt: timestamp('reviewedAt'),
  },
  (table) => ({ statusIndex: index('tutor_certificates_status_idx').on(table.status, table.submittedAt) }),
)

export const tutorAvailability = pgTable(
  'tutor_availability',
  {
    id: text('id').primaryKey(),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    weekday: smallint('weekday').notNull(),
    startTime: time('startTime').notNull(),
    endTime: time('endTime').notNull(),
  },
  (table) => ({ slotUnique: unique().on(table.tutorId, table.weekday, table.startTime, table.endTime) }),
)

export const tutorUnavailableDates = pgTable(
  'tutor_unavailable_dates',
  {
    id: text('id').primaryKey(),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    reason: text('reason'),
  },
  (table) => ({ dateUnique: unique().on(table.tutorId, table.date) }),
)

export const tutorFavorites = pgTable(
  'tutor_favorites',
  {
    id: text('id').primaryKey(),
    learnerId: uuid('learnerId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
  },
  (table) => ({ pairUnique: unique().on(table.learnerId, table.tutorId) }),
)

export const demoBookings = pgTable(
  'demo_bookings',
  {
    id: text('id').primaryKey(),
    learnerId: uuid('learnerId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    tutorId: uuid('tutorId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    scheduledAt: timestamp('scheduledAt', { withTimezone: true }),
    demoFee: numeric('demoFee', { precision: 10, scale: 2 }).notNull(),
    status: text('status').notNull().default('requested'),
    learnerDecisionAt: timestamp('learnerDecisionAt'),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  },
  (table) => ({
    learnerIndex: index('demo_bookings_learner_idx').on(table.learnerId, table.createdAt),
    tutorIndex: index('demo_bookings_tutor_idx').on(table.tutorId, table.createdAt),
  }),
)

export const regularSessions = pgTable(
  'regular_sessions',
  {
    id: text('id').primaryKey(),
    bookingId: text('bookingId').notNull().references(() => demoBookings.id, { onDelete: 'cascade' }),
    scheduledAt: timestamp('scheduledAt', { withTimezone: true }).notNull(),
    status: text('status').$type<'scheduled' | 'completed' | 'cancelled'>().notNull().default('scheduled'),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bookingTimeUnique: uniqueIndex('regular_sessions_booking_time_unique').on(table.bookingId, table.scheduledAt),
  }),
)

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    bookingId: text('bookingId').notNull().references(() => demoBookings.id, { onDelete: 'cascade' }),
    senderId: uuid('senderId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipientId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    readAt: timestamp('readAt'),
  },
  (table) => ({ bookingIndex: index('messages_booking_idx').on(table.bookingId, table.createdAt) }),
)

export const userReports = pgTable(
  'user_reports',
  {
    id: text('id').primaryKey(),
    reporterId: uuid('reporterId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    reportedUserId: uuid('reportedUserId').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    description: text('description').notNull(),
    evidencePath: text('evidencePath'),
    status: text('status').notNull().default('pending'),
    adminNotes: text('adminNotes'),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  },
  (table) => ({ statusIndex: index('user_reports_status_idx').on(table.status, table.createdAt) }),
)

export const contactSettings = pgTable('contact_settings', {
  singleton: boolean('singleton').primaryKey().notNull().default(true),
  contactEmail: text('contactEmail'),
  phone: text('phone'),
  whatsapp: text('whatsapp'),
  address: text('address'),
  emailEnabled: boolean('emailEnabled').notNull().default(false),
  phoneEnabled: boolean('phoneEnabled').notNull().default(false),
  whatsappEnabled: boolean('whatsappEnabled').notNull().default(false),
  addressEnabled: boolean('addressEnabled').notNull().default(false),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const contactSubmissions = pgTable('contact_submissions', {
  id: text('id').primaryKey(),
  fullName: text('fullName').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  ipHash: text('ipHash').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})

export const adminAuditLog = pgTable('admin_audit_log', {
  id: text('id').primaryKey(),
  actorId: uuid('actorId').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
  action: text('action').notNull(),
  targetType: text('targetType').notNull(),
  targetId: text('targetId'),
  details: jsonb('details').notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})
