import { useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ReportForm } from '@/components/report/ReportForm'
import { EmptyState, ErrorState, PageLoader, buttonClass } from '@/components/ui'
import { getOwnerItem } from '@/api/items'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import type { ItemType } from '@/types/db'

function ReportPage({ kind }: { kind: ItemType }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const [sp] = useSearchParams()
  const editId = sp.get('edit')
  const { data, loading, error, reload } = useAsync(() => (editId ? getOwnerItem(kind, editId) : Promise.resolve(null)), [editId, kind], { enabled: !!editId })
  const missing = !!editId && !loading && !error && (!data || data.user_id !== user?.id)

  return (
    <div className="container-page max-w-3xl py-6 sm:py-10">
      <Link to="/dashboard" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" />{t('common.back')}</Link>
      <h1 className="text-2xl font-semibold sm:text-3xl">{editId ? 'Edit report' : t(kind === 'lost' ? 'form.lost.title' : 'form.found.title')}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-400">{kind === 'lost' ? 'The more precise you are, the better FindIt can match it. Private details stay private.' : 'Thank you for helping. Describe what you found – keep one detail back so the real owner can prove it’s theirs.'}</p>
      {editId && loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : missing ? (
        <EmptyState title="Report not found" action={<Link to="/dashboard" className={buttonClass('glass')}>Back to dashboard</Link>}>It may have been deleted, or it belongs to another account.</EmptyState>
      ) : <ReportForm key={data?.id ?? 'new'} kind={kind} existing={data ?? undefined} />}
    </div>
  )
}
export const ReportLost = () => <ReportPage kind="lost" />
export const ReportFound = () => <ReportPage kind="found" />
