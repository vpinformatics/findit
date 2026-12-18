import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { EmptyState, buttonClass } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="container-page py-20">
      <EmptyState icon={<Compass className="h-7 w-7" />} title="This page is lost" action={<div className="flex gap-2"><Link to="/" className={buttonClass('primary')}>Go home</Link><Link to="/explore" className={buttonClass('glass')}>Explore reports</Link></div>}>
        Ironic, we know. The link may be broken or the page may have moved.</EmptyState>
    </div>
  )
}
