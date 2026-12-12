import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './TransportPages.css'
import { apiRequest, getCurrentUser } from './lib/api'

type Row = Record<string, unknown>
type User = { id: number; email: string; fullName: string; roles: string[] }
const value = (row: Row | undefined, key: string, fallback = ''): string => row?.[key] == null ? fallback : String(row[key])
const money = (amount: unknown) => `₹${Number(amount ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const localFuture = (hours: number) => { const date = new Date(Date.now() + hours * 3_600_000); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
const useApiQuery = <T,>(key: string, path: string, enabled = true, refetchInterval?: number) => useQuery({ queryKey: [key, path], queryFn: () => apiRequest<T>(path), enabled, refetchInterval })

const availabilityLabel = (t: TFunction, status: string) =>
  t(`transport.availabilityStatus.${status}`, { defaultValue: status })
const vehicleTypeLabel = (t: TFunction, type: string) =>
  t(`transport.vehicleTypes.${type}`, { defaultValue: type })
const unitLabel = (t: TFunction, unit: string) =>
  t(`transport.units.${unit}`, { defaultValue: unit })
const assignmentStatusLabel = (t: TFunction, status: string) =>
  t(`transport.assignmentStatus.${status}`, { defaultValue: status })
const payerLabel = (t: TFunction, party: string) =>
  t(`transport.payerParty.${party}`, { defaultValue: party })
const shipmentStatusLabel = (t: TFunction, status: string) =>
  t(`shipment.statuses.${status}`, { defaultValue: status.toLowerCase().replaceAll('_', ' ') })
const orderStatusLabel = (t: TFunction, status: string) =>
  t(`trading.statuses.${status}`, { defaultValue: status.toLowerCase().replaceAll('_', ' ') })

function Frame({ title, intro, children }: { title: string; intro: string; children?: React.ReactNode }) {
  const { t } = useTranslation()
  return (
    <main className="app-page">
      <p className="eyebrow eyebrow-muted"><span /> {t('transport.workspaceEyebrow')}</p>
      <h1>{title}</h1>
      <p className="page-intro">{intro}</p>
      {children}
    </main>
  )
}

export function TransportationPage() {
  const { t } = useTranslation()
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser })
  const user = session.data as User | null
  if (session.isPending) return <Frame title={t('transport.title')} intro={t('transport.loadingWorkspace')} />
  if (user?.roles.includes('TRANSPORTER')) return <TransporterWorkspace />
  if (user?.roles.includes('SELLER')) return <SellerTransportWorkspace />
  return <Frame title={t('shipment.trackingTitle')} intro={t('shipment.trackingIntro')}><OrdersAndTracking /></Frame>
}

function TransporterWorkspace() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [areaError, setAreaError] = useState('')
  const profile = useApiQuery<Row>('transporter-profile', '/api/v1/transporter/profile')
  const vehicles = useApiQuery<Row[]>('transporter-vehicles', '/api/v1/transporter/vehicles')
  const assignments = useApiQuery<Row[]>('transporter-assignments', '/api/v1/transporter/assignments')
  const saveProfile = useMutation({ mutationFn: (body: Row) => apiRequest('/api/v1/transporter/profile', { method: 'PUT', body: JSON.stringify(body) }), onSuccess: () => client.invalidateQueries({ queryKey: ['transporter-profile'] }) })
  const addVehicle = useMutation({ mutationFn: (body: Row) => apiRequest('/api/v1/transporter/vehicles', { method: 'POST', body: JSON.stringify(body) }), onSuccess: () => client.invalidateQueries({ queryKey: ['transporter-vehicles'] }) })
  const updateVehicle = useMutation({ mutationFn: ({ id, body }: { id: string; body: Row }) => apiRequest(`/api/v1/transporter/vehicles/${id}`, { method: 'PUT', body: JSON.stringify(body) }), onSuccess: () => client.invalidateQueries({ queryKey: ['transporter-vehicles'] }) })
  const accept = useMutation({ mutationFn: ({ id, code }: { id: string; code: string }) => apiRequest(`/api/v1/transport-assignments/${id}/accept`, { method: 'POST', body: JSON.stringify({ stage: 'TRANSPORTER_ASSIGNMENT', code }) }), onSuccess: () => client.invalidateQueries({ queryKey: ['transporter-assignments'] }) })
  const reject = useMutation({ mutationFn: (id: string) => apiRequest(`/api/v1/transport-assignments/${id}/reject`, { method: 'POST', body: '{}' }), onSuccess: () => client.invalidateQueries({ queryKey: ['transporter-assignments'] }) })
  function submitProfile(form: HTMLFormElement) {
    const data = new FormData(form)
    const lines = String(data.get('operatingAreas') ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    const areas = lines.map(line => {
      const [state, district, ...extra] = line.split('|').map(part => part.trim())
      return state && district && extra.length === 0 ? { state, district } : null
    })
    if (areas.some(area => area === null)) { setAreaError(t('transport.areaFormatError')); return }
    setAreaError('')
    saveProfile.mutate({ companyName: data.get('companyName'), handlingCapabilities: data.get('handlingCapabilities'), availabilityStatus: data.get('availabilityStatus'), operatingAreas: areas })
  }
  return (
    <Frame title={t('transport.transporterDashboardTitle')} intro={t('transport.transporterDashboardIntro')}>
      <div className="transport-columns">
        <section className="form-card">
          <h2>{t('transport.profileTitle')}</h2>
          {profile.isPending ? <p>{t('transport.loadingProfile')}</p> : profile.error ? <p role="alert" className="form-error">{profile.error.message}</p> : (
            <form className="transport-form" onSubmit={event => { event.preventDefault(); submitProfile(event.currentTarget) }}>
              <label>{t('transport.businessName')}<input name="companyName" defaultValue={value(profile.data, 'companyName')} maxLength={120} /></label>
              <label>{t('transport.handlingCapabilities')}<textarea name="handlingCapabilities" defaultValue={value(profile.data, 'handlingCapabilities')} rows={2} /></label>
              <label>
                {t('transport.availability')}
                <select name="availabilityStatus" defaultValue={value(profile.data, 'availabilityStatus', 'AVAILABLE')}>
                  <option value="AVAILABLE">{availabilityLabel(t, 'AVAILABLE')}</option>
                  <option value="BUSY">{availabilityLabel(t, 'BUSY')}</option>
                  <option value="UNAVAILABLE">{availabilityLabel(t, 'UNAVAILABLE')}</option>
                </select>
              </label>
              <label>{t('transport.serviceAreasLabel')}<textarea name="operatingAreas" rows={5} defaultValue={(profile.data?.operatingAreas as Row[] | undefined)?.map(area => `${value(area, 'state')} | ${value(area, 'district')}`).join('\n') ?? ''} /></label>
              <p className="muted">{t('transport.contactLine', { contact: value(profile.data, 'contactPhone', t('transport.addPhoneInProfile')) })}</p>
              {areaError && <p className="form-error" role="alert">{areaError}</p>}
              <button className="button button-primary" disabled={saveProfile.isPending}>{t('transport.saveServiceArea')}</button>
            </form>
          )}
        </section>
        <section className="form-card">
          <h2>{t('transport.addVehicleTitle')}</h2>
          <form className="transport-form" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); addVehicle.mutate({ vehicleType: data.get('vehicleType'), registrationNumber: data.get('registrationNumber'), capacityQuantity: Number(data.get('capacityQuantity')), capacityUnit: data.get('capacityUnit'), availabilityStatus: 'AVAILABLE', details: data.get('details') }); event.currentTarget.reset() }}>
            <label>
              {t('transport.vehicleType')}
              <select name="vehicleType">
                <option value="PICKUP">{vehicleTypeLabel(t, 'PICKUP')}</option>
                <option value="VAN">{vehicleTypeLabel(t, 'VAN')}</option>
                <option value="MINI_TRUCK">{vehicleTypeLabel(t, 'MINI_TRUCK')}</option>
                <option value="TRUCK">{vehicleTypeLabel(t, 'TRUCK')}</option>
                <option value="TRACTOR_TRAILER">{vehicleTypeLabel(t, 'TRACTOR_TRAILER')}</option>
                <option value="OTHER">{vehicleTypeLabel(t, 'OTHER')}</option>
              </select>
            </label>
            <label>{t('transport.registrationNumber')}<input name="registrationNumber" required placeholder={t('transport.registrationPlaceholder')} /></label>
            <label>{t('transport.cargoCapacity')}<input name="capacityQuantity" type="number" min="0.001" step="0.001" required /></label>
            <label>
              {t('transport.capacityUnit')}
              <select name="capacityUnit">
                <option value="KG">{unitLabel(t, 'KG')}</option>
                <option value="QUINTAL">{unitLabel(t, 'QUINTAL')}</option>
                <option value="TONNE">{unitLabel(t, 'TONNE')}</option>
              </select>
            </label>
            <label>{t('transport.vehicleDetails')}<input name="details" maxLength={300} placeholder={t('transport.vehicleDetailsPlaceholder')} /></label>
            <button className="button button-primary" disabled={addVehicle.isPending}>{t('transport.addVehicleButton')}</button>
          </form>
        </section>
      </div>
      {(saveProfile.error || addVehicle.error || updateVehicle.error) && <p role="alert" className="form-error">{(saveProfile.error || addVehicle.error || updateVehicle.error)?.message}</p>}
      <section id="vehicles" className="transport-section">
        <h2>{t('transport.yourVehiclesTitle')}</h2>
        {vehicles.isPending ? <p>{t('transport.loadingVehicles')}</p> : vehicles.error ? <p role="alert">{vehicles.error.message}</p> : vehicles.data?.length ? (
          <div className="data-grid">
            {vehicles.data.map(vehicle => (
              <article className="data-card" key={value(vehicle, 'id')}>
                <span className="status-pill">{vehicle.active ? t('transport.active') : t('transport.inactive')} · {availabilityLabel(t, value(vehicle, 'availabilityStatus'))}</span>
                <h3>{vehicleTypeLabel(t, value(vehicle, 'vehicleType'))} · {value(vehicle, 'registrationNumber')}</h3>
                <p>{t('transport.capacitySummary', { quantity: value(vehicle, 'capacityQuantity'), unit: unitLabel(t, value(vehicle, 'capacityUnit')), kg: value(vehicle, 'capacityKg') })}</p>
                <p>{value(vehicle, 'details') || t('transport.noAdditionalDetails')}</p>
                <button className="button button-outline" onClick={() => updateVehicle.mutate({ id: value(vehicle, 'id'), body: { vehicleType: value(vehicle, 'vehicleType'), registrationNumber: value(vehicle, 'registrationNumber'), capacityQuantity: Number(value(vehicle, 'capacityQuantity')), capacityUnit: value(vehicle, 'capacityUnit'), availabilityStatus: vehicle.availabilityStatus === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE', details: value(vehicle, 'details') } })}>
                  {vehicle.availabilityStatus === 'AVAILABLE' ? t('transport.markUnavailable') : t('transport.markAvailable')}
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>{t('transport.noVehiclesTitle')}</h3>
            <p>{t('transport.noVehiclesHint')}</p>
          </div>
        )}
      </section>
      <section id="assignments" className="transport-section">
        <h2>{t('transport.incomingAssignmentsTitle')}</h2>
        {assignments.isPending ? <p>{t('transport.loadingAssignments')}</p> : assignments.error ? <p role="alert">{assignments.error.message}</p> : assignments.data?.some(assignment => value(assignment, 'status') === 'PROPOSED') ? (
          <div className="data-grid">
            {assignments.data.filter(assignment => value(assignment, 'status') === 'PROPOSED').map(assignment => (
              <article className="data-card" key={value(assignment, 'id')}>
                <span className="status-pill">{assignmentStatusLabel(t, value(assignment, 'status'))}</span>
                <h3>{t('transport.orderHeading', { number: value(assignment, 'orderNumber') })}</h3>
                <p>{t('transport.assignmentCargoFreight', { quantity: value(assignment, 'cargoQuantity'), unit: unitLabel(t, value(assignment, 'unit')), charge: money(assignment.agreedCharge), payer: payerLabel(t, value(assignment, 'payerParty')) })}</p>
                {assignment.payerParty === 'BUYER' && !assignment.buyerFreightApprovedAt && <p className="form-error">{t('transport.waitingBuyerFreightApproval')}</p>}
                <p>{t('transport.shipmentStatusLine', { status: shipmentStatusLabel(t, value(assignment, 'shipmentStatus')) })}</p>
                <Link className="button button-outline" to={`/shipments/${value(assignment, 'shipmentId')}`}>{t('transport.openShipment')}</Link>
                <form className="inline-otp" onSubmit={event => { event.preventDefault(); const code = String(new FormData(event.currentTarget).get('code')); accept.mutate({ id: value(assignment, 'id'), code }) }}>
                  <label>{t('transport.sellerOtpLabel')}<input name="code" inputMode="numeric" pattern="[0-9]{4,8}" required /></label>
                  <button className="button button-primary" disabled={accept.isPending || (assignment.payerParty === 'BUYER' && !assignment.buyerFreightApprovedAt)}>{t('transport.acceptWithOtp')}</button>
                  <button type="button" className="button button-outline" onClick={() => reject.mutate(value(assignment, 'id'))}>{t('transport.reject')}</button>
                </form>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>{t('transport.noPendingProposalsTitle')}</h3>
            <p>{t('transport.noPendingProposalsHint')}</p>
          </div>
        )}
      </section>
      <section id="shipments" className="transport-section">
        <h2>{t('transport.activeDeliveriesTitle')}</h2>
        {assignments.isPending ? <p>{t('transport.loadingDeliveries')}</p> : assignments.error ? <p role="alert">{assignments.error.message}</p> : assignments.data?.some(assignment => ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(value(assignment, 'shipmentStatus'))) ? (
          <div className="data-grid">
            {assignments.data.filter(assignment => ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(value(assignment, 'shipmentStatus'))).map(assignment => (
              <article className="data-card" key={value(assignment, 'id')}>
                <span className="status-pill">{shipmentStatusLabel(t, value(assignment, 'shipmentStatus'))}</span>
                <h3>{t('transport.orderHeading', { number: value(assignment, 'orderNumber') })}</h3>
                <p>{t('transport.deliveryCargoFreight', { quantity: value(assignment, 'cargoQuantity'), unit: unitLabel(t, value(assignment, 'unit')), charge: money(assignment.agreedCharge) })}</p>
                <Link className="button button-primary" to={`/shipments/${value(assignment, 'shipmentId')}`}>{t('transport.openDelivery')}</Link>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>{t('transport.noActiveDeliveriesTitle')}</h3>
            <p>{t('transport.noActiveDeliveriesHint')}</p>
          </div>
        )}
      </section>
      {(accept.error || reject.error) && <p role="alert" className="form-error">{(accept.error || reject.error)?.message}</p>}
    </Frame>
  )
}

function SellerTransportWorkspace() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser })
  const user = session.data as User | null
  const orders = useApiQuery<Row[]>('orders', '/api/v1/orders')
  const [orderId, setOrderId] = useState('')
  const selected = orders.data?.find(order => value(order, 'id') === orderId)
  const transporters = useApiQuery<Row[]>('transporter-search', `/api/v1/transporters/search?orderId=${orderId}`, Boolean(orderId))
  const [selectedVehicle, setSelectedVehicle] = useState<Row | undefined>()
  const proposal = useMutation({
    mutationFn: (body: Row) => {
      const toIso = (raw: unknown, label: string) => {
        const text = String(raw ?? '').trim()
        const parsed = Date.parse(text)
        if (!text || !Number.isFinite(parsed)) {
          throw new Error(`Invalid ${label} date`)
        }
        return new Date(parsed).toISOString()
      }
      const payload: Row = {
        ...body,
        expectedPickupAt: toIso(body.expectedPickupAt, 'expected pickup'),
        expectedDeliveryAt: toIso(body.expectedDeliveryAt, 'expected delivery'),
      }
      return apiRequest<Row>(`/api/v1/orders/${orderId}/transport-assignment`, { method: 'POST', body: JSON.stringify(payload) })
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['orders'] })
      void client.invalidateQueries({ queryKey: ['transport-orders'] })
      void client.invalidateQueries({ queryKey: [`transport-history-${orderId}`] })
      void client.invalidateQueries({ queryKey: ['dashboard-metrics'] })
      void transporters.refetch()
      setSelectedVehicle(undefined)
    },
  })
  return (
    <Frame title={t('transport.sellerTitle')} intro={t('transport.sellerIntro')}>
      <section className="filter-bar">
        <label>
          {t('transport.confirmedOrder')}
          <select value={orderId} onChange={event => { setOrderId(event.target.value); setSelectedVehicle(undefined); proposal.reset() }}>
            <option value="">{t('transport.chooseOrder')}</option>
            {orders.data?.filter(row => ['CONFIRMED', 'TRANSPORT_PENDING'].includes(value(row, 'status')) && String(row.sellerId) === String(user?.id)).map(row => (
              <option key={value(row, 'id')} value={value(row, 'id')}>#{value(row, 'orderNumber')} · {value(row, 'listingTitle')} · {value(row, 'quantity')} {unitLabel(t, value(row, 'unit'))}</option>
            ))}
          </select>
        </label>
      </section>
      {orders.error && <p role="alert">{orders.error.message}</p>}
      {selected && (
        <>
          <h2>{t('transport.suitableTransporters')}</h2>
          {transporters.isPending ? <p>{t('transport.searchingTransporters')}</p> : transporters.error ? <p role="alert" className="form-error">{transporters.error.message}</p> : transporters.data?.length ? (
            <div className="data-grid">
              {transporters.data.map(item => (
                <article className="data-card" key={value(item, 'vehicleId')}>
                  <div className="page-actions">
                    <span className="status-pill">{availabilityLabel(t, 'AVAILABLE')}</span>
                    {item.servesDestination === true && <span className="status-pill">{t('transport.servesPickupAndDestination')}</span>}
                  </div>
                  <h3>{value(item, 'transporterName')}</h3>
                  <p>{vehicleTypeLabel(t, value(item, 'vehicleType'))} · {value(item, 'registrationNumber')}</p>
                  <p>{t('transport.capacityWithLabel', { quantity: value(item, 'capacityQuantity'), unit: unitLabel(t, value(item, 'capacityUnit')), kg: value(item, 'capacityKg') })}</p>
                  <p>{t('transport.servesArea', { district: value(item, 'district'), state: value(item, 'state') })}</p>
                  <p>{value(item, 'details') || t('transport.noVehicleDetails')}</p>
                  {item.contactPhone ? <a className="button button-outline" href={`tel:${value(item, 'contactPhone')}`}>{t('transport.callPhone', { phone: value(item, 'contactPhone') })}</a> : <p>{t('transport.phoneNotListed')}</p>}
                  <button className="button button-primary" onClick={() => setSelectedVehicle(item)}>{t('transport.recordAgreedTerms')}</button>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3>{t('transport.noSuitableVehiclesTitle')}</h3>
              <p>{t('transport.noSuitableVehiclesHint')}</p>
            </div>
          )}
        </>
      )}
      {selectedVehicle && selected && (
        <section key={`${orderId}-${value(selectedVehicle, 'vehicleId')}`} className="form-card transport-proposal">
          <h2>{t('transport.proposalHeading', { orderNumber: value(selected, 'orderNumber') })}</h2>
          <p>{t('transport.proposalFreightSeparate', { amount: money(selected.produceAmount) })}</p>
          <form className="transport-form" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); proposal.mutate({ transporterUserId: Number(selectedVehicle.transporterUserId), vehicleId: Number(selectedVehicle.vehicleId), cargoQuantity: Number(selected.quantity), unit: value(selected, 'unit'), pickupAddress: data.get('pickupAddress'), deliveryAddress: data.get('deliveryAddress'), pickupLatitude: data.get('pickupLatitude') ? Number(data.get('pickupLatitude')) : null, pickupLongitude: data.get('pickupLongitude') ? Number(data.get('pickupLongitude')) : null, deliveryLatitude: data.get('deliveryLatitude') ? Number(data.get('deliveryLatitude')) : null, deliveryLongitude: data.get('deliveryLongitude') ? Number(data.get('deliveryLongitude')) : null, expectedPickupAt: String(data.get('expectedPickupAt') ?? ''), expectedDeliveryAt: String(data.get('expectedDeliveryAt') ?? ''), agreedCharge: Number(data.get('agreedCharge')), payerParty: data.get('payerParty') }) }}>
            <label>{t('transport.pickupAddress')}<input name="pickupAddress" required defaultValue={value(selected, 'pickupAddress') || t('transport.defaultPickupAddress')} maxLength={300} /></label>
            <label>{t('transport.deliveryAddress')}<input name="deliveryAddress" required defaultValue={value(selected, 'deliveryAddress')} maxLength={300} /></label>
            <label>{t('transport.pickupLatitude')}<input name="pickupLatitude" type="number" min="-90" max="90" step="0.000001" defaultValue={selected.pickupLatitude != null ? String(selected.pickupLatitude) : ''} placeholder={t('transport.latitudePlaceholder')} /></label>
            <label>{t('transport.pickupLongitude')}<input name="pickupLongitude" type="number" min="-180" max="180" step="0.000001" defaultValue={selected.pickupLongitude != null ? String(selected.pickupLongitude) : ''} placeholder={t('transport.longitudePlaceholder')} /></label>
            <label>{t('transport.deliveryLatitude')}<input name="deliveryLatitude" type="number" min="-90" max="90" step="0.000001" placeholder={t('transport.latitudePlaceholder')} /></label>
            <label>{t('transport.deliveryLongitude')}<input name="deliveryLongitude" type="number" min="-180" max="180" step="0.000001" placeholder={t('transport.longitudePlaceholder')} /></label>
            <label>{t('transport.expectedPickup')}<input name="expectedPickupAt" type="datetime-local" required defaultValue={localFuture(2)} /></label>
            <label>{t('transport.expectedDelivery')}<input name="expectedDeliveryAt" type="datetime-local" required defaultValue={localFuture(6)} /></label>
            <label>{t('transport.agreedFreightCharge')}<input name="agreedCharge" type="number" min="0" step="0.01" required defaultValue="0" /></label>
            <label>
              {t('transport.freightPayer')}
              <select name="payerParty">
                <option value="SELLER">{payerLabel(t, 'SELLER')}</option>
                <option value="BUYER">{payerLabel(t, 'BUYER')}</option>
              </select>
            </label>
            <button className="button button-primary" disabled={proposal.isPending}>{t('transport.createProposal')}</button>
            <button type="button" className="button button-outline" onClick={() => setSelectedVehicle(undefined)}>{t('common.cancel')}</button>
          </form>
          {proposal.error && <p role="alert" className="form-error">{proposal.error.message}</p>}
        </section>
      )}
      {proposal.data && (
        <p className="success-note" role="status">
          {t('transport.proposalCreatedPrefix')}{' '}
          <Link to={`/shipments/${value(proposal.data, 'shipmentId')}`}>{t('transport.openShipment')}</Link>{' '}
          {t('transport.proposalCreatedSuffix')}
        </p>
      )}
      <OrdersAndTracking />
    </Frame>
  )
}

function OrdersAndTracking() {
  const { t } = useTranslation()
  const orders = useApiQuery<Row[]>('transport-orders', '/api/v1/orders')
  return (
    <section className="transport-section">
      <h2>{t('transport.ordersAndShipments')}</h2>
      {orders.isPending ? <p>{t('trading.loadingOrders')}</p> : orders.error ? <p role="alert" className="form-error">{orders.error.message}</p> : orders.data?.filter(order => ['CONFIRMED', 'TRANSPORT_PENDING', 'TRANSPORT_ASSIGNED', 'IN_TRANSIT', 'DELIVERED'].includes(value(order, 'status'))).map(order => (
        <article className="data-card compact-card" key={value(order, 'id')}>
          <span className="status-pill">{orderStatusLabel(t, value(order, 'status'))}</span>
          <h3>#{value(order, 'orderNumber')} · {value(order, 'listingTitle')}</h3>
          <p>{t('transport.produceAndFreight', { produce: money(order.produceAmount), freight: order.transportCharge == null ? t('transport.notRecorded') : money(order.transportCharge) })}</p>
          <Link className="button button-outline" to={`/orders/${value(order, 'id')}`}>{t('trading.orderDetails')}</Link>
          <OrderShipmentLinks orderId={value(order, 'id')} />
        </article>
      ))}
    </section>
  )
}

function OrderShipmentLinks({ orderId }: { orderId: string }) {
  const { t } = useTranslation()
  const assignments = useApiQuery<Row[]>(`transport-history-${orderId}`, `/api/v1/orders/${orderId}/transport-assignments`)
  if (assignments.isPending) return <p>{t('transport.loadingShipmentHistory')}</p>
  if (assignments.error) return <p role="alert" className="form-error">{assignments.error.message}</p>
  return (
    <div className="page-actions">
      {assignments.data?.map(assignment => (
        <Link className="button button-outline" key={value(assignment, 'id')} to={`/shipments/${value(assignment, 'shipmentId')}`}>
          {t('transport.shipmentLinkLabel', { id: value(assignment, 'shipmentId'), status: shipmentStatusLabel(t, value(assignment, 'shipmentStatus')) })}
        </Link>
      ))}
    </div>
  )
}

export function ShipmentPage() {
  const { t, i18n } = useTranslation()
  const { id = '' } = useParams()
  const client = useQueryClient()
  const shipment = useApiQuery<Row>(`shipment-${id}`, `/api/v1/shipments/${id}`, Boolean(id), 5_000)
  const positions = useApiQuery<Row>(`shipment-locations-${id}`, `/api/v1/shipments/${id}/locations`, Boolean(id), 10_000)
  const userQuery = useQuery({ queryKey: ['session'], queryFn: getCurrentUser })
  const user = userQuery.data as User | null
  const isTransporter = Boolean(user?.roles.includes('TRANSPORTER') && String(shipment.data?.transporterUserId) === String(user.id))
  const seller = Boolean(user?.roles.includes('SELLER') && String(shipment.data?.seller_id) === String(user.id))
  const buyer = Boolean(user?.roles.includes('BUYER') && String(shipment.data?.buyer_id) === String(user.id))
  const [issuedCode, setIssuedCode] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [gpsMessage, setGpsMessage] = useState('')
  const [watchingShipment, setWatchingShipment] = useState('')
  const [simulationStep, setSimulationStep] = useState(0)
  const issue = useMutation({ mutationFn: (stage: string) => apiRequest<Row>(`/api/v1/shipments/${id}/otp/issue`, { method: 'POST', body: JSON.stringify({ stage }) }), onSuccess: data => setIssuedCode(String(data.code)) })
  const verify = useMutation({ mutationFn: ({ stage, code }: { stage: string; code: string }) => apiRequest<Row>(`/api/v1/shipments/${id}/otp/verify`, { method: 'POST', body: JSON.stringify({ stage, code }) }), onSuccess: () => { setIssuedCode(''); setOtpCode(''); void client.invalidateQueries({ queryKey: [`shipment-${id}`] }); void client.invalidateQueries({ queryKey: [`shipment-locations-${id}`] }) } })
  const transit = useMutation({ mutationFn: () => apiRequest(`/api/v1/shipments/${id}/transit`, { method: 'POST', body: '{}' }), onSuccess: () => client.invalidateQueries({ queryKey: [`shipment-${id}`] }) })
  const simulate = useMutation({ mutationFn: (step: number) => { const start = { lat: Number(shipment.data?.pickupLatitude), lng: Number(shipment.data?.pickupLongitude) }, end = { lat: Number(shipment.data?.destinationLatitude), lng: Number(shipment.data?.destinationLongitude) }; const progress = step / 4; return apiRequest(`/api/v1/shipments/${id}/simulate-location`, { method: 'POST', body: JSON.stringify({ latitude: start.lat + (end.lat - start.lat) * progress, longitude: start.lng + (end.lng - start.lng) * progress, accuracyM: 25, observedAt: new Date().toISOString() }) }) }, onSuccess: () => client.invalidateQueries({ queryKey: [`shipment-locations-${id}`] }) })
  const approval = useMutation({
    mutationFn: (a: Row) => apiRequest(`/api/v1/transport-assignments/${value(a, 'assignmentId')}/buyer-freight-approval`, { method: 'POST', body: JSON.stringify({ approvedAmount: Number(a.agreedCharge) }) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [`shipment-${id}`] })
      void client.invalidateQueries({ queryKey: ['orders'] })
      void client.invalidateQueries({ queryKey: ['transport-orders'] })
      void client.invalidateQueries({ queryKey: ['payment-obligations'] })
      void client.invalidateQueries({ queryKey: ['financial-summary'] })
      void client.invalidateQueries({ queryKey: ['dashboard-metrics'] })
    },
  })
  const location = positions.data?.current as Row | undefined
  const start = { lat: Number(shipment.data?.pickupLatitude), lng: Number(shipment.data?.pickupLongitude) }
  const destination = { lat: Number(shipment.data?.destinationLatitude), lng: Number(shipment.data?.destinationLongitude) }
  const tracking = Boolean(positions.data?.trackingActive)
  const watching = watchingShipment === id
  const canMap = Boolean(location && location.latitude != null && location.longitude != null && Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude)))
  const shipmentStatus = value(shipment.data, 'status')
  const defaultVerifyStage = shipmentStatus === 'ASSIGNED' ? 'PICKUP' : shipmentStatus === 'IN_TRANSIT' ? 'DELIVERY' : 'TRANSPORTER_ASSIGNMENT'
  useEffect(() => {
    if (!watching || !tracking || !navigator.geolocation) return
    const watchId = navigator.geolocation.watchPosition(position => {
      apiRequest(`/api/v1/shipments/${id}/locations`, { method: 'POST', body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyM: position.coords.accuracy, observedAt: new Date(position.timestamp).toISOString() }) })
        .then(() => { setGpsMessage(t('shipment.gpsSaved')); client.invalidateQueries({ queryKey: [`shipment-locations-${id}`] }) })
        .catch(error => setGpsMessage(error instanceof Error ? error.message : t('shipment.gpsFailed')))
    }, error => {
      setGpsMessage(error.code === 1 ? t('shipment.gpsPermissionDenied') : t('shipment.gpsUnavailable'))
      setWatchingShipment('')
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 })
    return () => navigator.geolocation.clearWatch(watchId)
  }, [watching, tracking, id, client, t])
  return (
    <Frame title={shipment.data ? t('shipment.titleWithId', { id }) : t('shipment.trackingTitle')} intro={t('shipment.pageIntro')}>
      {shipment.isPending ? <p>{t('shipment.loading')}</p> : shipment.error ? <p role="alert" className="form-error">{shipment.error.message}</p> : shipment.data && (
        <>
          <div className="shipment-summary">
            <span className="status-pill">{shipmentStatusLabel(t, value(shipment.data, 'status'))}</span>
            <p>{t('shipment.orderAssignmentSummary', { orderNumber: value(shipment.data, 'orderNumber', '—'), assignmentId: value(shipment.data, 'assignmentId') })}</p>
            <p>{t('shipment.vehicleSummary', { vehicleType: vehicleTypeLabel(t, value(shipment.data, 'vehicleType', '')), registrationNumber: value(shipment.data, 'registrationNumber', '') })}</p>
            <p>{t('shipment.freightPaidBy', { charge: money(shipment.data.agreedCharge), payer: payerLabel(t, value(shipment.data, 'payerParty')) })}</p>
          </div>
          {buyer && shipmentStatus === 'PENDING' && shipment.data.payerParty === 'BUYER' && !shipment.data.buyerFreightApprovedAt && (
            <button className="button button-primary" disabled={approval.isPending} onClick={() => approval.mutate(shipment.data!)}>
              {t('shipment.approveFreight', { charge: money(shipment.data.agreedCharge) })}
            </button>
          )}
          {approval.error && <p role="alert" className="form-error">{approval.error.message}</p>}
          <section className="shipment-timeline">
            <h2>{t('shipment.timelineTitle')}</h2>
            {Array.isArray(shipment.data.timeline) ? (shipment.data.timeline as Row[]).map((item, index) => (
              <div className="timeline-step" key={`${value(item, 'status')}-${index}`}>
                <span className="timeline-dot" />
                <div>
                  <strong>{shipmentStatusLabel(t, value(item, 'status'))}</strong>
                  <time>{item.changedAt ? new Date(String(item.changedAt)).toLocaleString(i18n.language) : t('shipment.pending')}</time>
                </div>
              </div>
            )) : <p>{t('shipment.stateFallback', { status: shipmentStatusLabel(t, value(shipment.data, 'status')) })}</p>}
          </section>
          <section className="shipment-actions">
            <h2>{t('shipment.checkpointsTitle')}</h2>
            {seller && value(shipment.data, 'status') === 'PENDING' && <button className="button button-outline" onClick={() => issue.mutate('TRANSPORTER_ASSIGNMENT')}>{t('shipment.issueAssignmentOtp')}</button>}
            {seller && value(shipment.data, 'status') === 'ASSIGNED' && <button className="button button-outline" onClick={() => issue.mutate('PICKUP')}>{t('shipment.issuePickupOtp')}</button>}
            {buyer && value(shipment.data, 'status') === 'IN_TRANSIT' && <button className="button button-outline" onClick={() => issue.mutate('DELIVERY')}>{t('shipment.issueDeliveryOtp')}</button>}
            {issuedCode && (
              <div className="issued-otp" role="status">
                <strong>{t('shipment.showCodeOnce')}</strong>
                <output>{issuedCode}</output>
                <button className="button button-quiet" onClick={() => setIssuedCode('')}>{t('shipment.hideCode')}</button>
              </div>
            )}
            {isTransporter && (
              <>
                {!['DELIVERED', 'CANCELLED'].includes(shipmentStatus) && (
                  <form className="inline-otp" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); verify.mutate({ stage: String(data.get('stage')), code: otpCode }) }}>
                    <label>
                      {t('shipment.checkpoint')}
                      <select key={shipmentStatus} name="stage" defaultValue={defaultVerifyStage}>
                        <option value="TRANSPORTER_ASSIGNMENT">{t('shipment.checkpoints.TRANSPORTER_ASSIGNMENT')}</option>
                        <option value="PICKUP">{t('shipment.checkpoints.PICKUP')}</option>
                        <option value="DELIVERY">{t('shipment.checkpoints.DELIVERY')}</option>
                      </select>
                    </label>
                    <label>{t('shipment.code')}<input name="code" inputMode="numeric" pattern="[0-9]{4,8}" required value={otpCode} onChange={event => setOtpCode(event.target.value)} /></label>
                    <button className="button button-primary" disabled={verify.isPending}>{t('shipment.verifyCode')}</button>
                  </form>
                )}
                {value(shipment.data, 'status') === 'PICKED_UP' && <button className="button button-outline" onClick={() => transit.mutate()}>{t('shipment.startTransit')}</button>}
                {tracking && (
                  <button className="button button-primary" onClick={() => { if (!navigator.geolocation) { setGpsMessage(t('shipment.gpsUnsupported')); return } setWatchingShipment(watching ? '' : id) }}>
                    {watching ? t('shipment.stopGpsSharing') : t('shipment.startGpsSharing')}
                  </button>
                )}
              </>
            )}
            {(issue.error || verify.error || transit.error) && <p role="alert" className="form-error">{(issue.error || verify.error || transit.error)?.message}</p>}
            {gpsMessage && <p role="status">{gpsMessage}</p>}
            {isTransporter && tracking && positions.data?.simulationEnabled === true && shipment.data.pickupLatitude != null && shipment.data.destinationLatitude != null && (
              <button className="button button-outline" onClick={() => { const next = simulationStep >= 4 ? 1 : simulationStep + 1; setSimulationStep(next); simulate.mutate(next) }}>
                {t('shipment.advanceSimulatedRoute', { step: simulationStep })}
              </button>
            )}
            {simulate.error && <p role="alert" className="form-error">{simulate.error.message}</p>}
          </section>
          <section className="transport-section">
            <h2>{t('shipment.liveMapTitle')}</h2>
            {canMap && location ? (
              <TrackingMap
                current={[Number(location.latitude), Number(location.longitude)]}
                pickup={Number.isFinite(start.lat) ? [start.lat, start.lng] : undefined}
                destination={Number.isFinite(destination.lat) ? [destination.lat, destination.lng] : undefined}
              />
            ) : (
              <div className="empty-state">
                <h3>{t('shipment.noLocationTitle')}</h3>
                <p>{t('shipment.noLocationHint')}</p>
              </div>
            )}
            {canMap && location && (
              <p className="location-meta">
                <span className={`status-pill ${location.source === 'SIMULATED' ? 'status-simulated' : ''}`}>
                  {location.source === 'SIMULATED' ? t('shipment.sourceSimulated') : t('shipment.sourceDevice')}
                </span>{' '}
                {location.source === 'SIMULATED' ? t('shipment.demoPositionNote') : t('shipment.deviceGpsNote')} ·{' '}
                {t('shipment.observedAt', { time: new Date(String(location.observedAt)).toLocaleString(i18n.language) })} ·{' '}
                {positions.data?.stale ? t('shipment.staleUpdate') : t('shipment.currentUpdate')}
              </p>
            )}
            {positions.error && <p role="alert" className="form-error">{positions.error.message}</p>}
          </section>
        </>
      )}
    </Frame>
  )
}

function TrackingMap({ current, pickup, destination }: { current: [number, number]; pickup?: [number, number]; destination?: [number, number] }) {
  const { t } = useTranslation()
  const [tilesFailed, setTilesFailed] = useState(false)
  const [currentLatitude, currentLongitude] = current
  const pickupLatitude = pickup?.[0]
  const pickupLongitude = pickup?.[1]
  const destinationLatitude = destination?.[0]
  const destinationLongitude = destination?.[1]
  const points = useMemo<LatLngExpression[]>(() => {
    const result: LatLngExpression[] = [[currentLatitude, currentLongitude]]
    if (pickupLatitude !== undefined && pickupLongitude !== undefined) result.push([pickupLatitude, pickupLongitude])
    if (destinationLatitude !== undefined && destinationLongitude !== undefined) result.push([destinationLatitude, destinationLongitude])
    return result
  }, [currentLatitude, currentLongitude, pickupLatitude, pickupLongitude, destinationLatitude, destinationLongitude])
  return (
    <div className="tracking-map-wrap">
      {tilesFailed && <p className="map-warning">{t('shipment.mapTilesUnavailable')}</p>}
      <MapContainer center={current} zoom={7} scrollWheelZoom={false} className="tracking-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTilesFailed(true) }}
        />
        <Marker position={current} icon={L.divIcon({ className: 'shipment-marker', html: '<span></span>', iconSize: [24, 24], iconAnchor: [12, 12] })}>
          <Popup>{t('shipment.popupLatestPosition')}</Popup>
        </Marker>
        {pickup && <Marker position={pickup}><Popup>{t('shipment.popupPickup')}</Popup></Marker>}
        {destination && <Marker position={destination}><Popup>{t('shipment.popupDelivery')}</Popup></Marker>}
        <MapFit points={points} />
      </MapContainer>
    </div>
  )
}

function MapFit({ points }: { points: LatLngExpression[] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length > 1) map.fitBounds(new L.LatLngBounds(points), { padding: [24, 24] })
  }, [points, map])
  return null
}
