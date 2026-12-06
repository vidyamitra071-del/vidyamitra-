import Link from 'next/link'
import { ArrowUpRight, BadgeCheck, MapPin } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { FavoriteButton } from '@/components/tutors/favorite-button'

type TutorCardProps = {
  id: string
  name: string
  headline: string | null
  city: string | null
  hourlyFee: string | null
  demoFee: string | null
  profilePhoto: string | null
  skills: string[]
  verified: boolean
  demoFirst: boolean
  favorited: boolean
}

export function TutorCard({ tutor }: { tutor: TutorCardProps }) {
  const initials = tutor.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return (
    <Card className="tutor-result-card">
      <CardContent className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            {tutor.profilePhoto
              ? <img src={tutor.profilePhoto} alt="" className="tutor-avatar object-cover" />
              : <span className="tutor-avatar" aria-hidden="true">{initials}</span>}
            <div className="min-w-0 pt-1">
              <Link href={`/tutors/${encodeURIComponent(tutor.id)}`} className="tutor-name-link">
                <h2 className="truncate text-lg font-semibold">{tutor.name}</h2>
                <ArrowUpRight aria-hidden="true" />
              </Link>
              {tutor.city && <p className="tutor-location"><MapPin aria-hidden="true" />{tutor.city}</p>}
            </div>
          </div>
          <FavoriteButton tutorId={tutor.id} initialFavorited={tutor.favorited} />
        </div>
        <p className="tutor-headline">{tutor.headline || 'A thoughtful tutor, ready to meet you where you are.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {tutor.skills.slice(0, 4).map((skill) => <Badge key={skill} variant="secondary" className="skill-badge">{skill}</Badge>)}
          {tutor.verified && <Badge variant="outline" className="verified-badge"><BadgeCheck data-icon="inline-start" aria-hidden="true" /> Academic credentials reviewed</Badge>}
          {tutor.demoFirst && <Badge variant="outline">Demo first · credentials pending</Badge>}
        </div>
        <div className="tutor-card-footer">
          <div>
            <span className="fee-caption">Hourly rate</span>
            <strong>{tutor.hourlyFee ? `₹${Number(tutor.hourlyFee).toLocaleString('en-IN')}` : 'Ask tutor'}</strong>
          </div>
          <div>
<span className="fee-caption">Demo fee</span>
<strong>{tutor.demoFee !== null ? `₹${Number(tutor.demoFee).toLocaleString('en-IN')}` : 'Fee to agree'}</strong>
          </div>
          <Link href={`/tutors/${encodeURIComponent(tutor.id)}`} className="profile-link">View profile <span aria-hidden="true">→</span></Link>
        </div>
      </CardContent>
    </Card>
  )
}
