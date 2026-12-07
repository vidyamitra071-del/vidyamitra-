'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, LoaderCircle, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { SkillCategory, TutorVerificationStatus } from '@/lib/db/schema'

const categories: { value: SkillCategory; label: string }[] = [
  { value: 'academic', label: 'Academic' }, { value: 'programming', label: 'Technology & coding' },
  { value: 'languages', label: 'Languages' }, { value: 'communication', label: 'Communication' },
  { value: 'music', label: 'Music' }, { value: 'sports', label: 'Sports & fitness' },
  { value: 'arts', label: 'Arts & crafts' }, { value: 'other', label: 'Other' },
]

type InitialProfile = {
  headline: string | null
  bio: string | null
  city: string | null
  qualifications: string | null
  yearsExperience: number
  hourlyFee: string | null
  demoFee: string | null
  contactPhone: string | null
  contactWhatsapp: string | null
  shareContact: boolean
  profilePublished: boolean
  skills: { name: string; category: SkillCategory }[]
}

export function TutorProfileEditor({
  profile,
  verificationStatus,
}: {
  profile: InitialProfile | null
  verificationStatus: TutorVerificationStatus
}) {
  const router = useRouter()
  const [skills, setSkills] = useState(profile?.skills.length ? profile.skills : [{ name: '', category: 'academic' as SkillCategory }])
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeError, setNoticeError] = useState(false)

  function updateSkill(index: number, field: 'name' | 'category', value: string) {
    setSkills((current) => current.map((skill, itemIndex) => itemIndex === index ? { ...skill, [field]: value } as typeof skill : skill))
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const filteredSkills = skills.map((skill) => ({ ...skill, name: skill.name.trim() })).filter((skill) => skill.name.length)
    if (!filteredSkills.length) {
      setNotice('Add at least one subject or skill before saving your tutor profile.')
      setNoticeError(true)
      return
    }

    setPending(true)
    setNotice('')
    setNoticeError(false)
    try {
      const response = await fetch('/api/tutor/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          headline: data.get('headline'),
          bio: data.get('bio'),
          city: data.get('city'),
          qualifications: data.get('qualifications'),
          yearsExperience: Number(data.get('yearsExperience')),
          hourlyFee: Number(data.get('hourlyFee')),
          demoFee: Number(data.get('demoFee')),
          contactPhone: String(data.get('contactPhone') ?? '').trim(),
          contactWhatsapp: String(data.get('contactWhatsapp') ?? '').trim(),
          shareContact: data.get('shareContact') === 'on',
          profilePublished: data.get('profilePublished') === 'on',
          skills: filteredSkills,
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'We could not save your profile.')
      setNotice(result?.resubmitted ? 'Your updated application has been resubmitted for review.' : 'Your profile has been saved.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'We could not save your profile.')
      setNoticeError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={saveProfile} className="editor-form">
      <div className="editor-field-grid">
        <label className="form-field" htmlFor="headline"><span>Profile headline</span><Input id="headline" name="headline" required minLength={8} maxLength={120} defaultValue={profile?.headline ?? ''} placeholder="Tell learners what makes your teaching yours" /></label>
        <label className="form-field" htmlFor="city"><span>City</span><Input id="city" name="city" required minLength={2} maxLength={80} defaultValue={profile?.city ?? ''} placeholder="e.g. Pune" /></label>
        <label className="form-field" htmlFor="yearsExperience"><span>Years of experience</span><Input id="yearsExperience" name="yearsExperience" type="number" min="0" max="60" required defaultValue={profile?.yearsExperience ?? 0} /></label>
        <label className="form-field" htmlFor="hourlyFee"><span>Hourly rate (₹)</span><Input id="hourlyFee" name="hourlyFee" type="number" min="0" max="100000" step="50" required defaultValue={profile?.hourlyFee ?? ''} /></label>
        <label className="form-field" htmlFor="demoFee"><span>Listed demo fee (₹)</span><Input id="demoFee" name="demoFee" type="number" min="0" max="25000" step="50" required defaultValue={profile?.demoFee ?? ''} /></label>
      </div>
      <label className="form-field" htmlFor="bio"><span>How you teach</span><Textarea id="bio" name="bio" minLength={40} maxLength={2000} required rows={6} defaultValue={profile?.bio ?? ''} placeholder="Share your approach, experience and what a learner can expect from your sessions." /></label>
      <label className="form-field" htmlFor="qualifications"><span>Qualifications</span><Textarea id="qualifications" name="qualifications" maxLength={2000} rows={4} defaultValue={profile?.qualifications ?? ''} placeholder="List relevant qualifications, training, or credentials." /></label>
      <div className="editor-field-grid">
        <label className="form-field" htmlFor="contactPhone"><span>Phone number (international format)</span><Input id="contactPhone" name="contactPhone" type="tel" inputMode="tel" pattern="^\+[1-9][0-9]{7,14}$" maxLength={16} defaultValue={profile?.contactPhone ?? ''} placeholder="+919876543210" /></label>
        <label className="form-field" htmlFor="contactWhatsapp"><span>WhatsApp number (international format)</span><Input id="contactWhatsapp" name="contactWhatsapp" type="tel" inputMode="tel" pattern="^\+[1-9][0-9]{7,14}$" maxLength={16} defaultValue={profile?.contactWhatsapp ?? ''} placeholder="+919876543210" /></label>
      </div>
      <p className="text-sm text-muted-foreground">Contact details stay private and are shared only with a learner after their demo booking is confirmed.</p>
      <div className="skills-editor">
        <div className="editor-section-heading"><div><h3>Subjects &amp; skills</h3><p>Academic profiles without an approved certificate are marked demo-first. Regular sessions remain locked until a learner completes a demo and continues.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setSkills((current) => [...current, { name: '', category: 'academic' }])}><Plus data-icon="inline-start" aria-hidden="true" /> Add a skill</Button></div>
        {skills.map((skill, index) => <div className="skill-editor-row" key={index}>
          <label className="sr-only" htmlFor={`skill-${index}`}>Skill name {index + 1}</label>
          <Input id={`skill-${index}`} value={skill.name} minLength={2} maxLength={80} onChange={(event) => updateSkill(index, 'name', event.target.value)} placeholder="e.g. Algebra" />
          <label className="sr-only" htmlFor={`category-${index}`}>Skill category {index + 1}</label>
          <select id={`category-${index}`} className="select-control" value={skill.category} onChange={(event) => updateSkill(index, 'category', event.target.value)}>{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select>
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove skill ${index + 1}`} disabled={skills.length === 1} onClick={() => setSkills((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 aria-hidden="true" /></Button>
        </div>)}
      </div>
      <div className="checkbox-field"><input id="shareContact" name="shareContact" type="checkbox" defaultChecked={profile?.shareContact ?? false} /><label htmlFor="shareContact">I agree to share contact details with learners after a demo is confirmed.</label></div>
      <div className="checkbox-field publish-field"><input id="profilePublished" name="profilePublished" type="checkbox" disabled={verificationStatus !== 'approved'} defaultChecked={profile?.profilePublished ?? false} /><label htmlFor="profilePublished"><strong>Publish my tutor profile</strong><span>{verificationStatus === 'approved' ? 'Select this option and save to publish your profile in learner search. Academic profiles without an approved certificate are demo-first.' : 'This becomes available after your application is approved.'}</span></label></div>
      {notice && <p role="status" className={noticeError ? 'form-error' : 'form-feedback'}>{notice}</p>}
      <Button type="submit" disabled={pending} className="rounded-full px-6">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Save data-icon="inline-start" aria-hidden="true" />}{verificationStatus === 'approved' ? 'Save profile' : verificationStatus === 'pending' ? 'Save profile for Admin review' : 'Save & resubmit for Admin review'}</Button>
    </form>
  )
}
