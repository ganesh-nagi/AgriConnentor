import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiRequest, getCurrentUser } from './lib/api'
import { ProduceImage } from './lib/ProduceImage'
import { OfferAdvisor, sortOffers, type OfferCandidate, type OfferSortOption } from './features/trading/OfferAdvisor'
import { OrderFinancialSummaryCard } from './features/finance/EconomicsCalculator'

type Row = Record<string, unknown>
const text = (row: Row, key: string) => String(row[key] ?? '')
const money = (value: unknown) => `₹${Number(value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const tradingStatus = (t: TFunction, status: string) =>
  t(`trading.statuses.${status}`, { defaultValue: status.toLowerCase().replaceAll('_', ' ') })

export function OfferForm({ listingId, unit, minimum }: { listingId: string; unit: string; minimum: number }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const values: Record<string, unknown> = Object.fromEntries(new FormData(form).entries())
      values.requestedQuantity = Number(values.requestedQuantity)
      values.offeredPrice = Number(values.offeredPrice)
      if (!values.requiredDeliveryDate) delete values.requiredDeliveryDate
      if (!values.deliveryInfo) delete values.deliveryInfo
      return apiRequest(`/api/v1/listings/${listingId}/offers`, { method: 'POST', body: JSON.stringify(values) })
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['offers'] }) },
  })
  return (
    <form className="form-card listing-form" onSubmit={event => { event.preventDefault(); mutation.mutate(event.currentTarget) }}>
      <h3>{t('trading.offerFormTitle')}</h3>
      <label>{t('trading.quantityLabel', { unit })}<input name="requestedQuantity" type="number" min={minimum} step="0.001" required /></label>
      <label>{t('trading.offerPricePerUnit', { unit })}<input name="offeredPrice" type="number" min="0.01" step="0.01" required /></label>
      <label>{t('trading.requiredDeliveryDate')}<input name="requiredDeliveryDate" type="date" max="2099-12-31" /></label>
      <label>{t('trading.deliveryNotes')}<textarea name="deliveryInfo" maxLength={500} /></label>
      {mutation.error && <p className="form-error" role="alert">{mutation.error.message}</p>}
      {mutation.isSuccess && <p role="status">{t('trading.offerSubmitted')}</p>}
      <button className="button button-primary" disabled={mutation.isPending}>
        {mutation.isPending ? t('trading.submittingOffer') : t('trading.submitOffer')}
      </button>
    </form>
  )
}

export function ListingOffersPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [sortBy, setSortBy] = useState<OfferSortOption>('revenueDesc')
  const listing = useQuery({ queryKey: ['listing-detail', id], queryFn: () => apiRequest<Row>(`/api/v1/listings/${id}`), enabled: Boolean(id) })
  const offers = useQuery({ queryKey: ['listing-offers', id], queryFn: () => apiRequest<Row[]>(`/api/v1/listings/${id}/offers`) })
  const shortlist = useMutation({
    mutationFn: ({ offerId, quantity }: { offerId: string; quantity: number }) => apiRequest(`/api/v1/offers/${offerId}/shortlist`, { method: 'POST', body: JSON.stringify({ requestedQuantity: quantity }) }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['listing-offers', id] }); void client.invalidateQueries({ queryKey: ['listing-detail', id] }) },
  })
  const decline = useMutation({ mutationFn: (offerId: string) => apiRequest(`/api/v1/offers/${offerId}/decline`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['listing-offers', id] }) } })
  const negotiate = useMutation({
    mutationFn: (offerId: string) => apiRequest<Row>(`/api/v1/offers/${offerId}/agreements`, { method: 'POST' }),
    onSuccess: result => {
      void client.invalidateQueries({ queryKey: ['agreements'] })
      navigate(`/agreements/${text(result, 'id')}`)
    },
  })
  const candidates: OfferCandidate[] = (offers.data ?? []).map(row => ({
    id: String(row.id ?? ''),
    buyerName: text(row, 'buyerName'),
    requestedQuantity: Number(row.requestedQuantity ?? 0),
    offeredPrice: Number(row.offeredPrice ?? 0),
    potentialRevenue: row.potentialRevenue != null ? Number(row.potentialRevenue) : undefined,
    requiredDeliveryDate: row.requiredDeliveryDate ? String(row.requiredDeliveryDate) : null,
    expiresAt: row.expiresAt ? String(row.expiresAt) : null,
    status: text(row, 'status'),
  }))
  const sortedRows = sortOffers(candidates, sortBy)
    .map(candidate => (offers.data ?? []).find(row => String(row.id ?? '') === String(candidate.id)))
    .filter((row): row is Row => Boolean(row))
  const availableQty = Number(listing.data?.availableQuantity ?? 0)
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.sellerWorkspace')}</p>
      <h1>{t('trading.buyerOffersTitle')}</h1>
      <p className="page-intro">{t('trading.buyerOffersIntro')}</p>
      {offers.data && offers.data.length > 0 && listing.data && (
        <OfferAdvisor
          offers={candidates}
          availableQuantity={availableQty}
          unit={listing.data.unit ? String(listing.data.unit) : 'KG'}
          sortBy={sortBy}
          onSortChange={setSortBy}
        />
      )}
      {offers.isPending ? <p>{t('trading.loadingOffers')}</p> : offers.error ? <p role="alert">{offers.error.message}</p> : sortedRows.length ? (
        <div className="data-grid">
          {sortedRows.map(row => (
            <article className="data-card" key={text(row, 'id')}>
              <span className="status-pill">{tradingStatus(t, text(row, 'status'))}</span>
              <h2>{text(row, 'buyerName')}</h2>
              <p>{t('trading.quantityValue', { quantity: text(row, 'requestedQuantity') })}</p>
              <p>{t('trading.offerPerUnit', { amount: money(row.offeredPrice) })}</p>
              <strong>{t('trading.potentialRevenue', { amount: money(row.potentialRevenue) })}</strong>
              <p>{t('trading.expiresAt', { date: text(row, 'expiresAt') })}</p>
              {text(row, 'status') === 'SUBMITTED' && (
                <form className="page-actions" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); shortlist.mutate({ offerId: text(row, 'id'), quantity: Number(data.get('quantity')) }) }}>
                  <label>{t('trading.reserveQuantity')}<input name="quantity" type="number" min="0.001" step="0.001" max={text(row, 'requestedQuantity')} defaultValue={text(row, 'requestedQuantity')} required /></label>
                  <button className="button button-primary" disabled={shortlist.isPending}>{t('trading.shortlistAndReserve')}</button>
                  <button type="button" className="button button-outline" onClick={() => decline.mutate(text(row, 'id'))}>{t('trading.decline')}</button>
                </form>
              )}
              {['RESERVED', 'ACCEPTED_FOR_AGREEMENT'].includes(text(row, 'status')) && (
                <button type="button" className="button button-primary" disabled={negotiate.isPending} onClick={() => negotiate.mutate(text(row, 'id'))}>
                  {t('trading.startPhoneNegotiation')}
                </button>
              )}
              {(shortlist.error || decline.error || negotiate.error) && <p className="form-error" role="alert">{(shortlist.error || decline.error || negotiate.error)?.message}</p>}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h2>{t('trading.noOffersYet')}</h2>
          <p>{t('trading.noOffersYetHint')}</p>
        </div>
      )}
    </main>
  )
}

export function OffersPage() {
  const { t } = useTranslation()
  const offers = useQuery({ queryKey: ['offers'], queryFn: () => apiRequest<Row[]>('/api/v1/offers/mine') })
  const reservations = useQuery({ queryKey: ['reservations'], queryFn: () => apiRequest<Row[]>('/api/v1/reservations/mine') })
  const client = useQueryClient()
  const navigate = useNavigate()
  const withdraw = useMutation({ mutationFn: (id: string) => apiRequest(`/api/v1/offers/${id}/withdraw`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['offers'] }) } })
  const negotiate = useMutation({ mutationFn: (id: string) => apiRequest<Row>(`/api/v1/offers/${id}/agreements`, { method: 'POST' }), onSuccess: result => { void client.invalidateQueries({ queryKey: ['agreements'] }); navigate(`/agreements/${text(result, 'id')}`) } })
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.buyerWorkspace')}</p>
      <h1>{t('trading.myOffersTitle')}</h1>
      <p className="page-intro">{t('trading.myOffersIntro')}</p>
      {offers.isPending ? <p>{t('trading.loadingOffers')}</p> : offers.error ? <p role="alert">{offers.error.message}</p> : offers.data?.length ? (
        <div className="data-grid">
          {offers.data.map(row => {
            const reservation = reservations.data?.find(item => text(item, 'offerId') === text(row, 'id') && text(item, 'status') === 'ACTIVE')
            return (
              <article className="data-card" key={text(row, 'id')}>
                <span className="status-pill">{tradingStatus(t, text(row, 'status'))}</span>
                <h2>{text(row, 'listingTitle')}</h2>
                <p>{t('trading.offerSummaryLine', { quantity: text(row, 'requestedQuantity'), price: money(row.offeredPrice), revenue: money(row.potentialRevenue) })}</p>
                {reservation && (
                  <>
                    <p>{t('trading.reservationLine', { quantity: text(reservation, 'quantity'), approval: tradingStatus(t, text(reservation, 'allocationApproval')), expiresAt: text(reservation, 'expiresAt') })}</p>
                    {text(reservation, 'allocationApproval') === 'PENDING_BUYER'
                      ? <AllocationActions id={text(reservation, 'id')} />
                      : <button className="button button-primary" onClick={() => negotiate.mutate(text(row, 'id'))}>{t('trading.startPhoneNegotiation')}</button>}
                  </>
                )}
                {text(row, 'status') === 'SUBMITTED' && <button className="button button-outline" onClick={() => withdraw.mutate(text(row, 'id'))}>{t('trading.withdrawOffer')}</button>}
                {(withdraw.error || negotiate.error) && <p className="form-error" role="alert">{(withdraw.error || negotiate.error)?.message}</p>}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="empty-state">
          <h2>{t('trading.noBuyerOffers')}</h2>
          <Link className="button button-primary" to="/marketplace">{t('trading.browseProduce')}</Link>
        </div>
      )}
    </main>
  )
}

function AllocationActions({ id }: { id: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const decide = useMutation({ mutationFn: (action: 'approve' | 'reject') => apiRequest(`/api/v1/reservations/${id}/allocation/${action}`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['reservations'] }); void client.invalidateQueries({ queryKey: ['offers'] }) } })
  return (
    <div className="page-actions">
      <span>{t('trading.partialAllocationNotice')}</span>
      <button className="button button-primary" onClick={() => decide.mutate('approve')}>{t('trading.approveAllocation')}</button>
      <button className="button button-outline" onClick={() => decide.mutate('reject')}>{t('trading.rejectAndRelease')}</button>
      {decide.error && <p className="form-error" role="alert">{decide.error.message}</p>}
    </div>
  )
}

export function AgreementsPage() {
  const { t } = useTranslation()
  const agreements = useQuery({ queryKey: ['agreements'], queryFn: () => apiRequest<Row[]>('/api/v1/agreements/mine') })
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.tradingLabel')}</p>
      <h1>{t('trading.agreementsTitle')}</h1>
      <p className="page-intro">{t('trading.agreementsIntro')}</p>
      {agreements.isPending ? <p>{t('trading.loadingAgreements')}</p> : agreements.error ? <p role="alert">{agreements.error.message}</p> : agreements.data?.length ? (
        <div className="data-grid">
          {agreements.data.map(row => {
            const waiting = text(row, 'status') === 'AWAITING_CONFIRMATION'
            const nextAction = waiting
              ? (row.youConfirmedVersion ? t('trading.waitingOtherParty') : t('trading.yourConfirmationNeeded'))
              : text(row, 'status') === 'CONFIRMED'
                ? t('trading.bothConfirmedOrderReady')
                : t('trading.reviewLatestStatus')
            return (
              <article className="data-card transaction-card" key={text(row, 'id')}>
                <div className="transaction-card-heading">
                  <ProduceImage crop={text(row, 'commodity')} className="transaction-image" />
                  <div>
                    <span className="status-pill">{tradingStatus(t, text(row, 'status'))}</span>
                    <h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2>
                    <p>{t('trading.commodityVersion', { commodity: text(row, 'commodity'), version: text(row, 'agreementVersion') })}</p>
                  </div>
                </div>
                <p>{t('trading.quantityAtPricePerUnit', { quantity: text(row, 'negotiatedQuantity'), unit: text(row, 'unit'), price: money(row.negotiatedUnitPrice) })}</p>
                <p>{t('trading.deliveryDateLine', { date: text(row, 'deliveryDate') })}</p>
                <p className="next-action">{nextAction}</p>
                <Link className="button button-outline" to={`/agreements/${text(row, 'id')}`}>{t('trading.reviewTerms')}</Link>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="empty-state">
          <h2>{t('trading.noAgreementsTitle')}</h2>
          <p>{t('trading.noAgreementsHint')}</p>
          <Link className="button button-primary" to="/offers">{t('trading.viewOffers')}</Link>
        </div>
      )}
    </main>
  )
}

export function AgreementDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const client = useQueryClient()
  const agreement = useQuery({ queryKey: ['agreement', id], queryFn: () => apiRequest<Row>(`/api/v1/agreements/${id}`) })
  const revisions = useQuery({ queryKey: ['agreement-revisions', id], queryFn: () => apiRequest<Row[]>(`/api/v1/agreements/${id}/revisions`) })
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false })
  const navigate = useNavigate()
  const edit = useMutation({ mutationFn: (form: HTMLFormElement) => { const values: Record<string, unknown> = Object.fromEntries(new FormData(form).entries()); values.negotiatedQuantity = Number(values.negotiatedQuantity); values.negotiatedUnitPrice = Number(values.negotiatedUnitPrice); return apiRequest(`/api/v1/agreements/${id}`, { method: 'PUT', body: JSON.stringify(values) }) }, onSuccess: () => { void client.invalidateQueries({ queryKey: ['agreement', id] }); void client.invalidateQueries({ queryKey: ['agreement-revisions', id] }); void client.invalidateQueries({ queryKey: ['agreements'] }) } })
  const confirm = useMutation({ mutationFn: (row: Row) => apiRequest<Row>(`/api/v1/agreements/${id}/confirm`, { method: 'POST', body: JSON.stringify({ agreementVersion: Number(row.agreementVersion), allocatedQuantity: Number(row.negotiatedQuantity) }) }), onSuccess: result => { void client.invalidateQueries({ queryKey: ['agreement', id] }); void client.invalidateQueries({ queryKey: ['agreements'] }); if (result.order) { void client.invalidateQueries({ queryKey: ['orders'] }); navigate(`/orders/${text(result.order as Row, 'id')}`) } } })
  const reject = useMutation({ mutationFn: () => apiRequest(`/api/v1/agreements/${id}/reject`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['agreement', id] }); void client.invalidateQueries({ queryKey: ['agreements'] }) } })
  const row = agreement.data
  const currentUser = session.data as Row | null
  const partyRole = String(currentUser?.id ?? '') === text(row ?? {}, 'sellerId') ? 'SELLER' : String(currentUser?.id ?? '') === text(row ?? {}, 'buyerId') ? 'BUYER' : ''
  const confirmations = (row?.confirmations as Row[] | undefined) ?? []
  const ownConfirmation = confirmations.some(item => text(item, 'partyRole') === partyRole && text(item, 'agreementVersion') === text(row ?? {}, 'agreementVersion'))
  const nextParty = ownConfirmation ? (partyRole === 'SELLER' ? 'BUYER' : 'SELLER') : partyRole
  const roleLabel = (role: string) => role === 'SELLER' ? t('trading.sellerRole') : role === 'BUYER' ? t('trading.buyerRole') : role
  const partyLowerLabel = (role: string) => role === 'SELLER' ? t('trading.sellerPartyLower') : role === 'BUYER' ? t('trading.buyerPartyLower') : role.toLowerCase()
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.agreementLabel')}</p>
      <h1>{t('trading.reviewAgreementTitle')}</h1>
      {agreement.isPending ? <p>{t('trading.loadingAgreement')}</p> : agreement.error || !row ? <p role="alert">{agreement.error?.message ?? t('trading.agreementNotFound')}</p> : (
        <>
          <p className="page-intro">{t('trading.agreementDetailIntro', { version: text(row, 'agreementVersion'), status: tradingStatus(t, text(row, 'status')) })}</p>
          <section className="data-grid">
            <article className="data-card">
              <ProduceImage crop={text(row, 'commodity')} className="transaction-image" />
              <h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2>
              <h3>{t('trading.authorizedParties')}</h3>
              <Contact contact={row.sellerContact as Row} label={t('trading.sellerRole')} />
              <Contact contact={row.buyerContact as Row} label={t('trading.buyerRole')} />
              {text(row, 'status') === 'AWAITING_CONFIRMATION' && (
                <p className="next-action">
                  {partyRole
                    ? ownConfirmation
                      ? t('trading.waitingPartyConfirmation', { party: partyLowerLabel(nextParty) })
                      : t('trading.yourPartyConfirmationNeeded', { party: partyLowerLabel(partyRole) })
                    : t('trading.onlyBuyerSellerConfirm')}
                </p>
              )}
            </article>
            <article className="data-card">
              <h2>{t('trading.currentTerms')}</h2>
              <p>{t('trading.quantityAtPricePerUnit', { quantity: text(row, 'negotiatedQuantity'), unit: text(row, 'unit'), price: money(row.negotiatedUnitPrice) })}</p>
              <p>{t('trading.deliveryDateAddress', { date: text(row, 'deliveryDate'), address: text(row, 'deliveryAddress') })}</p>
              {Boolean(row.destinationDistrict || row.destinationState) && (
                <p>{t('market.district')}: {text(row, 'destinationDistrict')}, {text(row, 'destinationState')}</p>
              )}
              <p>{t('trading.notesLine', { notes: text(row, 'termsNotes') || t('trading.none') })}</p>
              <p>{t('trading.produceAmountSeparateTransport', { amount: money(Number(row.negotiatedQuantity) * Number(row.negotiatedUnitPrice)) })}</p>
              <div>
                {confirmations.map(item => (
                  <p key={text(item, 'partyRole')}>
                    {t('trading.partyConfirmedVersion', { party: roleLabel(text(item, 'partyRole')), version: text(item, 'agreementVersion') })}
                  </p>
                ))}
              </div>
            </article>
          </section>
          {['DRAFT', 'AWAITING_CONFIRMATION'].includes(text(row, 'status')) && (
            <form key={`${id}-${text(row, 'agreementVersion')}`} className="form-card listing-form" onSubmit={event => { event.preventDefault(); edit.mutate(event.currentTarget) }}>
              <h2>{t('trading.proposeRevisedTerms')}</h2>
              <label>{t('trading.quantity')}<input name="negotiatedQuantity" type="number" min="0.001" step="0.001" defaultValue={text(row, 'negotiatedQuantity')} required /></label>
              <label>{t('trading.producePricePerUnit')}<input name="negotiatedUnitPrice" type="number" min="0.01" step="0.01" defaultValue={text(row, 'negotiatedUnitPrice')} required /></label>
              <label>{t('trading.deliveryDate')}<input name="deliveryDate" type="date" defaultValue={text(row, 'deliveryDate')} required /></label>
              <label>{t('trading.deliveryAddress')}<input name="deliveryAddress" maxLength={300} defaultValue={text(row, 'deliveryAddress')} required /></label>
              <label>{t('market.state')}<input name="destinationState" maxLength={80} defaultValue={text(row, 'destinationState')} placeholder="Andhra Pradesh" /></label>
              <label>{t('market.district')}<input name="destinationDistrict" maxLength={80} defaultValue={text(row, 'destinationDistrict')} placeholder="Vijayawada" /></label>
              <label>{t('trading.termsNotes')}<textarea name="termsNotes" maxLength={2000} defaultValue={text(row, 'termsNotes')} /></label>
              <button className="button button-outline" disabled={edit.isPending}>{t('trading.saveNewVersion')}</button>
            </form>
          )}
          {text(row, 'status') === 'AWAITING_CONFIRMATION' && (
            <div className="page-actions">
              <button className="button button-primary" disabled={!partyRole || ownConfirmation || confirm.isPending} onClick={() => confirm.mutate(row)}>
                {ownConfirmation ? t('trading.versionConfirmed') : t('trading.confirmVersion', { version: text(row, 'agreementVersion') })}
              </button>
              <button className="button button-outline" disabled={reject.isPending} onClick={() => reject.mutate()}>{t('trading.rejectAndReleaseReservation')}</button>
            </div>
          )}
          {text(row, 'status') === 'CONFIRMED' && (
            <div className="page-actions">
              <Link className="button button-primary" to="/orders">{t('dashboard.viewOrders')}</Link>
            </div>
          )}
          {(edit.error || confirm.error || reject.error) && <p className="form-error" role="alert">{(edit.error || confirm.error || reject.error)?.message}</p>}
          <h2>{t('trading.termHistory')}</h2>
          {revisions.data?.map(revision => (
            <article className="data-card" key={text(revision, 'agreementVersion')}>
              <strong>{t('trading.versionNumber', { version: text(revision, 'agreementVersion') })}</strong>
              <p>{t('trading.revisionSummary', { quantity: text(revision, 'negotiatedQuantity'), unit: text(revision, 'unit'), price: money(revision.negotiatedUnitPrice), date: text(revision, 'deliveryDate') })}</p>
            </article>
          ))}
        </>
      )}
    </main>
  )
}

function Contact({ contact, label }: { contact?: Row; label: string }) {
  const { t } = useTranslation()
  return <p>{label}: {text(contact ?? {}, 'fullName')} · {contact?.phone ? String(contact.phone) : t('trading.noPhoneProvided')}</p>
}

export function OrdersPage() {
  const { t } = useTranslation()
  const orders = useQuery({ queryKey: ['orders'], queryFn: () => apiRequest<Row[]>('/api/v1/orders') })
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.tradingLabel')}</p>
      <h1>{t('trading.ordersTitle')}</h1>
      <p className="page-intro">{t('trading.ordersIntro')}</p>
      {orders.isPending ? <p>{t('trading.loadingOrders')}</p> : orders.error ? <p role="alert">{orders.error.message}</p> : orders.data?.length ? (
        <div className="data-grid">
          {orders.data.map(row => (
            <article className="data-card transaction-card" key={text(row, 'id')}>
              <div className="transaction-card-heading">
                <ProduceImage crop={text(row, 'commodity')} className="transaction-image" />
                <div>
                  <span className="status-pill">{tradingStatus(t, text(row, 'status'))}</span>
                  <h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2>
                  <p>{t('trading.orderNumberLine', { number: text(row, 'orderNumber') })}</p>
                </div>
              </div>
              <p>{t('trading.quantityAtPricePerUnit', { quantity: text(row, 'quantity'), unit: text(row, 'unit'), price: money(row.unitPrice) })}</p>
              <p>{t('trading.produceTotalLine', { amount: money(row.produceAmount) })}</p>
              <p>{t('trading.transportationLine', { charge: row.transportCharge == null ? t('trading.notAgreed') : money(row.transportCharge) })}</p>
              <p>{t('trading.sellerBuyerLine', { seller: text(row, 'sellerName'), buyer: text(row, 'buyerName') })}</p>
              <p>{t('trading.deliveryDateValue', { date: text(row, 'deliveryDate') })}</p>
              <Link className="button button-outline" to={`/orders/${text(row, 'id')}`}>{t('trading.orderDetails')}</Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h2>{t('trading.noConfirmedOrders')}</h2>
          <p>{t('trading.noConfirmedOrdersHint')}</p>
        </div>
      )}
    </main>
  )
}

export function OrderDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const client = useQueryClient()
  const order = useQuery({ queryKey: ['order', id], queryFn: () => apiRequest<Row>(`/api/v1/orders/${id}`) })
  const assignments = useQuery({ queryKey: ['order-transport-assignments', id], queryFn: () => apiRequest<Row[]>(`/api/v1/orders/${id}/transport-assignments`), enabled: Boolean(id) })
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false })
  const cancel = useMutation({ mutationFn: () => apiRequest<Row>(`/api/v1/orders/${id}/cancel`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['orders'] }); void client.invalidateQueries({ queryKey: ['order', id] }) } })
  const row = order.data
  const currentUser = session.data as Row | null
  const isBuyer = Boolean(row?.buyerId != null && currentUser?.id != null && String(currentUser.id) === text(row, 'buyerId'))
  const assignmentRows = Array.isArray(assignments.data) ? assignments.data : []
  const buyerFreightToApprove = isBuyer
    ? assignmentRows.filter(item => text(item, 'status') === 'PROPOSED' && text(item, 'payerParty') === 'BUYER' && !item.buyerFreightApprovedAt)
    : []
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('trading.orderLabel')}</p>
      <h1>{t('trading.orderDetailsTitle')}</h1>
      {order.isPending ? <p>{t('trading.loadingOrder')}</p> : order.error || !row ? <p role="alert">{order.error?.message ?? t('trading.orderNotFound')}</p> : (
        <>
          <section className="data-grid">
            <article className="data-card">
              <ProduceImage crop={text(row, 'commodity')} className="transaction-image" />
              <span className="status-pill">{tradingStatus(t, text(row, 'status'))}</span>
              <h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2>
              <p>{t('trading.orderQuantitySummary', { number: text(row, 'orderNumber'), quantity: text(row, 'quantity'), unit: text(row, 'unit') })}</p>
              <p>{t('trading.confirmedProducePrice', { amount: money(row.unitPrice) })}</p>
              <p>{t('trading.produceTotalLine', { amount: money(row.produceAmount) })}</p>
              <p>{t('trading.transportationChargeLine', { charge: row.transportCharge == null ? t('trading.notNegotiated') : money(row.transportCharge) })}</p>
              <p>{t('trading.deliveryDateAddress', { date: text(row, 'deliveryDate'), address: text(row, 'deliveryAddress') })}</p>
              {Boolean(row.destinationDistrict || row.destinationState) && (
                <p>{t('market.district')}: {text(row, 'destinationDistrict')}, {text(row, 'destinationState')}</p>
              )}
            </article>
            <article className="data-card">
              <h2>{t('trading.participants')}</h2>
              <Contact label={t('trading.sellerRole')} contact={row.sellerContact as Row} />
              <Contact label={t('trading.buyerRole')} contact={row.buyerContact as Row} />
            </article>
          </section>
          {(text(row, 'status') !== 'CANCELLED' || assignmentRows.length > 0) && (
            <div className="page-actions">
              {buyerFreightToApprove.map(item => (
                <Link className="button button-primary" key={`approve-${text(item, 'id')}`} to={`/shipments/${text(item, 'shipmentId')}`}>
                  {t('shipment.approveFreight', { charge: money(item.agreedCharge) })}
                </Link>
              ))}
              {assignmentRows.map(item => (
                <Link className="button button-outline" key={text(item, 'id')} to={`/shipments/${text(item, 'shipmentId')}`}>
                  {t('transport.shipmentLinkLabel', {
                    id: text(item, 'shipmentId'),
                    status: t(`shipment.statuses.${text(item, 'shipmentStatus')}`, {
                      defaultValue: text(item, 'shipmentStatus').toLowerCase().replaceAll('_', ' '),
                    }),
                  })}
                </Link>
              ))}
              {text(row, 'status') !== 'CANCELLED' && (
                <Link className="button button-primary" to="/transport">{t('trading.arrangeOrTrackTransport')}</Link>
              )}
            </div>
          )}
          <OrderFinancialSummaryCard orderId={id} />
          <h2>{t('trading.orderProgress')}</h2>
          {(row.history as Row[] | undefined)?.length ? (
            <ol className="order-timeline">
              {(row.history as Row[]).map((event, index) => (
                <li key={`${text(event, 'toStatus')}-${index}`}>
                  <span className="timeline-state">{tradingStatus(t, text(event, 'toStatus'))}</span>
                  <time>{text(event, 'changedAt')}</time>
                  <p>{text(event, 'reason')}</p>
                </li>
              ))}
            </ol>
          ) : <p>{t('trading.noOrderHistory')}</p>}
          {['CONFIRMED', 'TRANSPORT_PENDING'].includes(text(row, 'status')) && (
            <div className="page-actions">
              <button className="button button-outline" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t('trading.requestMutualCancellation')}</button>
              {cancel.isSuccess && (
                <span role="status">
                  {cancel.data?.cancellationPending ? t('trading.waitingOtherPartyConsent') : t('trading.orderCancelledInventoryReturned')}
                </span>
              )}
            </div>
          )}
          {cancel.error && <p className="form-error" role="alert">{cancel.error.message}</p>}
        </>
      )}
    </main>
  )
}
