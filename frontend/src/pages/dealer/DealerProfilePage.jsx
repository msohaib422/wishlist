import { PageHeader } from '../../components/ui/Misc'
import ProfileInformationCard from '../../components/ProfileInformationCard'

export default function DealerProfilePage() {
  return (
    <div>
      <PageHeader
        eyebrow="Dealer workspace / Account"
        title="Profile"
        description="Update the personal details shown on your account. Email changes follow existing account verification rules and are read-only here."
      />
      <ProfileInformationCard title="Profile information" subtitle="Full name, picture and contact details" />
    </div>
  )
}
