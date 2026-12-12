import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiRequest, getCurrentUser } from './lib/api'
import { ProduceImage } from './lib/ProduceImage'

type Row = Record<string, unknown>
const text = (row: Row, key: string) => String(row[key] ?? '')
const money = (value: unknown) => `₹${Number(value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

export function OfferForm({ listingId, unit, minimum }: { listingId: string; unit: string; minimum: number }) {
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
  return <form className="form-card listing-form" onSubmit={event => { event.preventDefault(); mutation.mutate(event.currentTarget) }}>
    <h3>Make a buyer offer</h3>
    <label>Quantity ({unit})<input name="requestedQuantity" type="number" min={minimum} step="0.001" required /></label>
    <label>Offer price per {unit}<input name="offeredPrice" type="number" min="0.01" step="0.01" required /></label>
    <label>Required delivery date<input name="requiredDeliveryDate" type="date" /></label>
    <label>Delivery notes<textarea name="deliveryInfo" maxLength={500} /></label>
    {mutation.error && <p className="form-error" role="alert">{mutation.error.message}</p>}
    {mutation.isSuccess && <p role="status">Offer submitted. The seller will review your quantity and price.</p>}
    <button className="button button-primary" disabled={mutation.isPending}>{mutation.isPending ? 'Submitting…' : 'Submit offer'}</button>
  </form>
}

export function ListingOffersPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const offers = useQuery({ queryKey: ['listing-offers', id], queryFn: () => apiRequest<Row[]>(`/api/v1/listings/${id}/offers`) })
  const shortlist = useMutation({
    mutationFn: ({ offerId, quantity }: { offerId: string; quantity: number }) => apiRequest(`/api/v1/offers/${offerId}/shortlist`, { method: 'POST', body: JSON.stringify({ requestedQuantity: quantity }) }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['listing-offers', id] }) },
  })
  const decline = useMutation({ mutationFn: (offerId: string) => apiRequest(`/api/v1/offers/${offerId}/decline`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['listing-offers', id] }) } })
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Seller workspace</p><h1>Buyer offers</h1><p className="page-intro">Compare the requested quantity, price and potential produce revenue. Shortlisting temporarily reserves inventory.</p>
    {offers.isPending ? <p>Loading offers…</p> : offers.error ? <p role="alert">{offers.error.message}</p> : offers.data?.length ? <div className="data-grid">{offers.data.map(row => <article className="data-card" key={text(row, 'id')}><span className="status-pill">{text(row, 'status')}</span><h2>{text(row, 'buyerName')}</h2><p>Quantity: {text(row, 'requestedQuantity')}</p><p>Offer: {money(row.offeredPrice)} per unit</p><strong>Potential revenue: {money(row.potentialRevenue)}</strong><p>Expires: {text(row, 'expiresAt')}</p>{text(row, 'status') === 'SUBMITTED' && <form className="page-actions" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); shortlist.mutate({ offerId: text(row, 'id'), quantity: Number(data.get('quantity')) }) }}><label>Reserve quantity<input name="quantity" type="number" min="0.001" step="0.001" max={text(row, 'requestedQuantity')} defaultValue={text(row, 'requestedQuantity')} required /></label><button className="button button-primary" disabled={shortlist.isPending}>Shortlist and reserve</button><button type="button" className="button button-outline" onClick={() => decline.mutate(text(row, 'id'))}>Decline</button></form>}{(shortlist.error || decline.error) && <p className="form-error" role="alert">{(shortlist.error || decline.error)?.message}</p>}</article>)}</div> : <div className="empty-state"><h2>No offers yet</h2><p>Buyer offers will appear here with quantity and revenue comparisons.</p></div>}
  </main>
}

export function OffersPage() {
  const offers = useQuery({ queryKey: ['offers'], queryFn: () => apiRequest<Row[]>('/api/v1/offers/mine') })
  const reservations = useQuery({ queryKey: ['reservations'], queryFn: () => apiRequest<Row[]>('/api/v1/reservations/mine') })
  const client = useQueryClient()
  const navigate = useNavigate()
  const withdraw = useMutation({ mutationFn: (id: string) => apiRequest(`/api/v1/offers/${id}/withdraw`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['offers'] }) } })
  const negotiate = useMutation({ mutationFn: (id: string) => apiRequest<Row>(`/api/v1/offers/${id}/agreements`, { method: 'POST' }), onSuccess: result => { void client.invalidateQueries({ queryKey: ['agreements'] }); navigate(`/agreements/${text(result, 'id')}`) } })
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Buyer workspace</p><h1>My offers</h1><p className="page-intro">Track offers, reserved allocations and negotiation status.</p>{offers.isPending ? <p>Loading offers…</p> : offers.error ? <p role="alert">{offers.error.message}</p> : offers.data?.length ? <div className="data-grid">{offers.data.map(row => { const reservation = reservations.data?.find(item => text(item, 'offerId') === text(row, 'id') && text(item, 'status') === 'ACTIVE'); return <article className="data-card" key={text(row, 'id')}><span className="status-pill">{text(row, 'status')}</span><h2>{text(row, 'listingTitle')}</h2><p>{text(row, 'requestedQuantity')} at {money(row.offeredPrice)} per unit · potential {money(row.potentialRevenue)}</p>{reservation && <><p>Reserved: {text(reservation, 'quantity')} · {text(reservation, 'allocationApproval')} · expires {text(reservation, 'expiresAt')}</p>{text(reservation, 'allocationApproval') === 'PENDING_BUYER' ? <AllocationActions id={text(reservation, 'id')} /> : <button className="button button-primary" onClick={() => negotiate.mutate(text(row, 'id'))}>Start phone negotiation</button>}</>}{text(row, 'status') === 'SUBMITTED' && <button className="button button-outline" onClick={() => withdraw.mutate(text(row, 'id'))}>Withdraw offer</button>}{(withdraw.error || negotiate.error) && <p className="form-error" role="alert">{(withdraw.error || negotiate.error)?.message}</p>}</article> })}</div> : <div className="empty-state"><h2>No buyer offers</h2><Link className="button button-primary" to="/marketplace">Browse produce</Link></div>}</main>
}

function AllocationActions({ id }: { id: string }) {
  const client = useQueryClient()
  const decide = useMutation({ mutationFn: (action: 'approve' | 'reject') => apiRequest(`/api/v1/reservations/${id}/allocation/${action}`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['reservations'] }); void client.invalidateQueries({ queryKey: ['offers'] }) } })
  return <div className="page-actions"><span>The seller proposed a partial allocation.</span><button className="button button-primary" onClick={() => decide.mutate('approve')}>Approve allocation</button><button className="button button-outline" onClick={() => decide.mutate('reject')}>Reject and release</button>{decide.error && <p className="form-error" role="alert">{decide.error.message}</p>}</div>
}

export function AgreementsPage() {
  const agreements = useQuery({ queryKey: ['agreements'], queryFn: () => apiRequest<Row[]>('/api/v1/agreements/mine') })
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Trading</p><h1>Agreements</h1><p className="page-intro">Review the produce, delivery terms and current version. Both parties confirm the same terms before an order is created.</p>{agreements.isPending ? <p>Loading agreements…</p> : agreements.error ? <p role="alert">{agreements.error.message}</p> : agreements.data?.length ? <div className="data-grid">{agreements.data.map(row => { const waiting = text(row, 'status') === 'AWAITING_CONFIRMATION'; const nextAction = waiting ? (row.youConfirmedVersion ? 'You confirmed this version. Waiting for the other party.' : 'Your confirmation is needed next.') : text(row, 'status') === 'CONFIRMED' ? 'Both parties confirmed; the order is ready.' : 'Review the latest agreement status.'; return <article className="data-card transaction-card" key={text(row, 'id')}><div className="transaction-card-heading"><ProduceImage crop={text(row, 'commodity')} className="transaction-image"/><div><span className="status-pill">{text(row, 'status')}</span><h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2><p>{text(row, 'commodity')} · Version {text(row, 'agreementVersion')}</p></div></div><p>{text(row, 'negotiatedQuantity')} {text(row, 'unit')} at {money(row.negotiatedUnitPrice)} per unit</p><p>Delivery {text(row, 'deliveryDate')}</p><p className="next-action">{nextAction}</p><Link className="button button-outline" to={`/agreements/${text(row, 'id')}`}>Review terms</Link></article> })}</div> : <div className="empty-state"><h2>No agreements underway</h2><p>Shortlisted offers appear here when a party starts negotiation.</p><Link className="button button-primary" to="/offers">View offers</Link></div>}</main>
}

export function AgreementDetailPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const agreement = useQuery({ queryKey: ['agreement', id], queryFn: () => apiRequest<Row>(`/api/v1/agreements/${id}`) })
  const revisions = useQuery({ queryKey: ['agreement-revisions', id], queryFn: () => apiRequest<Row[]>(`/api/v1/agreements/${id}/revisions`) })
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false })
  const navigate = useNavigate()
  const edit = useMutation({ mutationFn: (form: HTMLFormElement) => { const values: Record<string, unknown> = Object.fromEntries(new FormData(form).entries()); values.negotiatedQuantity = Number(values.negotiatedQuantity); values.negotiatedUnitPrice = Number(values.negotiatedUnitPrice); return apiRequest(`/api/v1/agreements/${id}`, { method: 'PUT', body: JSON.stringify(values) }) }, onSuccess: () => { void client.invalidateQueries({ queryKey: ['agreement', id] }); void client.invalidateQueries({ queryKey: ['agreement-revisions', id] }) } })
  const confirm = useMutation({ mutationFn: (row: Row) => apiRequest<Row>(`/api/v1/agreements/${id}/confirm`, { method: 'POST', body: JSON.stringify({ agreementVersion: Number(row.agreementVersion), allocatedQuantity: Number(row.negotiatedQuantity) }) }), onSuccess: result => { void client.invalidateQueries({ queryKey: ['agreement', id] }); void client.invalidateQueries({ queryKey: ['agreements'] }); if (result.order) { void client.invalidateQueries({ queryKey: ['orders'] }); navigate(`/orders/${text(result.order as Row, 'id')}`) } } })
  const reject = useMutation({ mutationFn: () => apiRequest(`/api/v1/agreements/${id}/reject`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['agreement', id] }) } })
  const row = agreement.data
  const currentUser = session.data as Row | null
  const partyRole = String(currentUser?.id ?? '') === text(row ?? {}, 'sellerId') ? 'SELLER' : String(currentUser?.id ?? '') === text(row ?? {}, 'buyerId') ? 'BUYER' : ''
  const confirmations = (row?.confirmations as Row[] | undefined) ?? []
  const ownConfirmation = confirmations.some(item => text(item, 'partyRole') === partyRole && text(item, 'agreementVersion') === text(row ?? {}, 'agreementVersion'))
  const nextParty = ownConfirmation ? (partyRole === 'SELLER' ? 'BUYER' : 'SELLER') : partyRole
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Agreement</p><h1>Review the agreement</h1>{agreement.isPending ? <p>Loading agreement…</p> : agreement.error || !row ? <p role="alert">{agreement.error?.message ?? 'Agreement not found'}</p> : <><p className="page-intro">Version {text(row, 'agreementVersion')} · {text(row, 'status')}. A provisional selection is not a confirmed order. Both parties confirm the same version after reviewing the terms.</p><section className="data-grid"><article className="data-card"><ProduceImage crop={text(row, 'commodity')} className="transaction-image"/><h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2><h3>Authorized parties</h3><Contact contact={row.sellerContact as Row} label="Seller" /><Contact contact={row.buyerContact as Row} label="Buyer" />{text(row, 'status') === 'AWAITING_CONFIRMATION' && <p className="next-action">{partyRole ? ownConfirmation ? `You confirmed this version. Waiting for ${nextParty.toLowerCase()} confirmation.` : `Your ${partyRole.toLowerCase()} confirmation is needed next.` : 'Only the buyer and seller can confirm this agreement.'}</p>}</article><article className="data-card"><h2>Current terms</h2><p>{text(row, 'negotiatedQuantity')} {text(row, 'unit')} at {money(row.negotiatedUnitPrice)} per unit</p><p>Delivery: {text(row, 'deliveryDate')} · {text(row, 'deliveryAddress')}</p><p>Notes: {text(row, 'termsNotes') || 'None'}</p><p>Produce amount: {money(Number(row.negotiatedQuantity) * Number(row.negotiatedUnitPrice))}. Transport is recorded separately and is not included.</p><div>{confirmations.map(item => <p key={text(item, 'partyRole')}>{text(item, 'partyRole')} confirmed version {text(item, 'agreementVersion')}</p>)}</div></article></section>
    {['DRAFT', 'AWAITING_CONFIRMATION'].includes(text(row, 'status')) && <form className="form-card listing-form" onSubmit={event => { event.preventDefault(); edit.mutate(event.currentTarget) }}><h2>Propose revised terms</h2><label>Quantity<input name="negotiatedQuantity" type="number" min="0.001" step="0.001" defaultValue={text(row, 'negotiatedQuantity')} required /></label><label>Produce price per unit<input name="negotiatedUnitPrice" type="number" min="0.01" step="0.01" defaultValue={text(row, 'negotiatedUnitPrice')} required /></label><label>Delivery date<input name="deliveryDate" type="date" defaultValue={text(row, 'deliveryDate')} required /></label><label>Delivery address<input name="deliveryAddress" maxLength={300} defaultValue={text(row, 'deliveryAddress')} required /></label><label>Terms notes<textarea name="termsNotes" maxLength={2000} defaultValue={text(row, 'termsNotes')} /></label><button className="button button-outline" disabled={edit.isPending}>Save new version</button></form>}
    {text(row, 'status') === 'AWAITING_CONFIRMATION' && <div className="page-actions"><button className="button button-primary" disabled={!partyRole || ownConfirmation || confirm.isPending} onClick={() => confirm.mutate(row)}>{ownConfirmation ? 'Version confirmed' : `Confirm version ${text(row, 'agreementVersion')}`}</button><button className="button button-outline" disabled={reject.isPending} onClick={() => reject.mutate()}>Reject and release reservation</button></div>}
    {(edit.error || confirm.error || reject.error) && <p className="form-error" role="alert">{(edit.error || confirm.error || reject.error)?.message}</p>}
    <h2>Term history</h2>{revisions.data?.map(revision => <article className="data-card" key={text(revision, 'agreementVersion')}><strong>Version {text(revision, 'agreementVersion')}</strong><p>{text(revision, 'negotiatedQuantity')} {text(revision, 'unit')} at {money(revision.negotiatedUnitPrice)} · {text(revision, 'deliveryDate')}</p></article>)}
  </>}</main>
}

function Contact({ contact, label }: { contact?: Row; label: string }) { return <p>{label}: {text(contact ?? {}, 'fullName')} · {contact?.phone ? String(contact.phone) : 'No phone number provided'}</p> }

export function OrdersPage() {
  const orders = useQuery({ queryKey: ['orders'], queryFn: () => apiRequest<Row[]>('/api/v1/orders') })
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Trading</p><h1>Orders</h1><p className="page-intro">Confirmed produce prices are locked. Transportation charges remain separate.</p>{orders.isPending ? <p>Loading orders…</p> : orders.error ? <p role="alert">{orders.error.message}</p> : orders.data?.length ? <div className="data-grid">{orders.data.map(row => <article className="data-card transaction-card" key={text(row, 'id')}><div className="transaction-card-heading"><ProduceImage crop={text(row, 'commodity')} className="transaction-image"/><div><span className="status-pill">{text(row, 'status')}</span><h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2><p>Order {text(row, 'orderNumber')}</p></div></div><p>{text(row, 'quantity')} {text(row, 'unit')} at {money(row.unitPrice)} per unit</p><p>Produce total: {money(row.produceAmount)}</p><p>Transportation: {row.transportCharge == null ? 'Not agreed' : money(row.transportCharge)} (separate)</p><p>Seller: {text(row, 'sellerName')} · Buyer: {text(row, 'buyerName')}</p><p>Delivery date: {text(row, 'deliveryDate')}</p><Link className="button button-outline" to={`/orders/${text(row, 'id')}`}>Order details</Link></article>)}</div> : <div className="empty-state"><h2>No confirmed orders</h2><p>Orders are created when both parties confirm an agreement.</p></div>}</main>
}

export function OrderDetailPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const order = useQuery({ queryKey: ['order', id], queryFn: () => apiRequest<Row>(`/api/v1/orders/${id}`) })
  const cancel = useMutation({ mutationFn: () => apiRequest<Row>(`/api/v1/orders/${id}/cancel`, { method: 'POST' }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['orders'] }); void client.invalidateQueries({ queryKey: ['order', id] }) } })
  const row = order.data
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Order</p><h1>Order details</h1>{order.isPending ? <p>Loading order…</p> : order.error || !row ? <p role="alert">{order.error?.message ?? 'Order not found'}</p> : <><section className="data-grid"><article className="data-card"><ProduceImage crop={text(row, 'commodity')} className="transaction-image"/><span className="status-pill">{text(row, 'status')}</span><h2>{text(row, 'listingTitle') || text(row, 'commodity')}</h2><p>Order {text(row, 'orderNumber')} · {text(row, 'quantity')} {text(row, 'unit')}</p><p>Confirmed produce price: {money(row.unitPrice)} per unit</p><p>Produce total: {money(row.produceAmount)}</p><p>Transportation charge: {row.transportCharge == null ? 'Not negotiated' : money(row.transportCharge)} (separate)</p><p>Delivery: {text(row, 'deliveryDate')} · {text(row, 'deliveryAddress')}</p></article><article className="data-card"><h2>Participants</h2><Contact label="Seller" contact={row.sellerContact as Row} /><Contact label="Buyer" contact={row.buyerContact as Row} /></article></section><h2>Order progress</h2>{(row.history as Row[] | undefined)?.length ? <ol className="order-timeline">{(row.history as Row[]).map((event, index) => <li key={`${text(event, 'toStatus')}-${index}`}><span className="timeline-state">{text(event, 'toStatus')}</span><time>{text(event, 'changedAt')}</time><p>{text(event, 'reason')}</p></li>)}</ol> : <p>No recorded order status changes yet.</p>}{['CONFIRMED', 'TRANSPORT_PENDING'].includes(text(row, 'status')) && <div className="page-actions"><button className="button button-outline" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Request mutual pre-pickup cancellation</button>{cancel.isSuccess && <span role="status">{cancel.data?.cancellationPending ? 'Waiting for the other party’s consent.' : 'Order cancelled and eligible inventory returned.'}</span>}</div>}{cancel.error && <p className="form-error" role="alert">{cancel.error.message}</p>}</>}</main>
}
