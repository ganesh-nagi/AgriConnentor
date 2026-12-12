import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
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
const money = (value: unknown) => `₹${Number(value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const localFuture = (hours: number) => { const date = new Date(Date.now() + hours * 3_600_000); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
const useApiQuery = <T,>(key: string, path: string, enabled = true, refetchInterval?: number) => useQuery({ queryKey: [key, path], queryFn: () => apiRequest<T>(path), enabled, refetchInterval })

function Frame({ title, intro, children }: { title: string; intro: string; children?: React.ReactNode }) {
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> Transportation workspace</p><h1>{title}</h1><p className="page-intro">{intro}</p>{children}</main>
}

export function TransportationPage() {
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser })
  const user = session.data as User | null
  if (session.isPending) return <Frame title="Transport" intro="Loading your secure workspace…" />
  if (user?.roles.includes('TRANSPORTER')) return <TransporterWorkspace />
  if (user?.roles.includes('SELLER')) return <SellerTransportWorkspace />
  return <Frame title="Shipment tracking" intro="Open a confirmed order or shipment shared with your account."><OrdersAndTracking /></Frame>
}

function TransporterWorkspace() {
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
    if (areas.some(area => area === null)) { setAreaError('Use one service area per line in the format State | District.'); return }
    setAreaError('')
    saveProfile.mutate({ companyName: data.get('companyName'), handlingCapabilities: data.get('handlingCapabilities'), availabilityStatus: data.get('availabilityStatus'), operatingAreas: areas })
  }
  return <Frame title="Transporter dashboard" intro="Maintain your service area and fleet, then review incoming confirmed-order assignments.">
    <div className="transport-columns">
      <section className="form-card"><h2>Transporter profile</h2>
        {profile.isPending ? <p>Loading your saved service area…</p> : profile.error ? <p role="alert" className="form-error">{profile.error.message}</p> : <form className="transport-form" onSubmit={event => { event.preventDefault(); submitProfile(event.currentTarget) }}>
          <label>Business name<input name="companyName" defaultValue={value(profile.data,'companyName')} maxLength={120} /></label><label>Handling capabilities<textarea name="handlingCapabilities" defaultValue={value(profile.data,'handlingCapabilities')} rows={2} /></label><label>Availability<select name="availabilityStatus" defaultValue={value(profile.data,'availabilityStatus','AVAILABLE')}><option>AVAILABLE</option><option>BUSY</option><option>UNAVAILABLE</option></select></label><label>Service areas (one per line: State | District)<textarea name="operatingAreas" rows={5} defaultValue={(profile.data?.operatingAreas as Row[]|undefined)?.map(area=>`${value(area,'state')} | ${value(area,'district')}`).join('\n')??''} /></label><p className="muted">Contact: {value(profile.data,'contactPhone','Add a phone number in your profile')}</p>{areaError&&<p className="form-error" role="alert">{areaError}</p>}<button className="button button-primary" disabled={saveProfile.isPending}>Save service area</button>
        </form>}
      </section>
      <section className="form-card"><h2>Add a vehicle</h2><form className="transport-form" onSubmit={event => { event.preventDefault(); const data=new FormData(event.currentTarget); addVehicle.mutate({ vehicleType:data.get('vehicleType'), registrationNumber:data.get('registrationNumber'), capacityQuantity:Number(data.get('capacityQuantity')), capacityUnit:data.get('capacityUnit'), availabilityStatus:'AVAILABLE', details:data.get('details') }); event.currentTarget.reset() }}>
        <label>Vehicle type<select name="vehicleType"><option>PICKUP</option><option>VAN</option><option>MINI_TRUCK</option><option>TRUCK</option><option>TRACTOR_TRAILER</option><option>OTHER</option></select></label><label>Registration number<input name="registrationNumber" required placeholder="AP 01 AB 1234" /></label><label>Cargo capacity<input name="capacityQuantity" type="number" min="0.001" step="0.001" required /></label><label>Capacity unit<select name="capacityUnit"><option>KG</option><option>QUINTAL</option><option>TONNE</option></select></label><label>Vehicle details<input name="details" maxLength={300} placeholder="Body type, loading equipment" /></label><button className="button button-primary" disabled={addVehicle.isPending}>Add vehicle</button>
      </form></section>
    </div>
    {(saveProfile.error||addVehicle.error||updateVehicle.error) && <p role="alert" className="form-error">{(saveProfile.error||addVehicle.error||updateVehicle.error)?.message}</p>}
    <section id="vehicles" className="transport-section"><h2>Your vehicles</h2>{vehicles.isPending?<p>Loading vehicles…</p>:vehicles.error?<p role="alert">{vehicles.error.message}</p>:vehicles.data?.length?<div className="data-grid">{vehicles.data.map(vehicle=><article className="data-card" key={value(vehicle,'id')}><span className="status-pill">{vehicle.active?'ACTIVE':'INACTIVE'} · {value(vehicle,'availabilityStatus')}</span><h3>{value(vehicle,'vehicleType')} · {value(vehicle,'registrationNumber')}</h3><p>Capacity {value(vehicle,'capacityQuantity')} {value(vehicle,'capacityUnit')} ({value(vehicle,'capacityKg')} kg)</p><p>{value(vehicle,'details','No additional details')}</p><button className="button button-outline" onClick={()=>updateVehicle.mutate({id:value(vehicle,'id'),body:{vehicleType:value(vehicle,'vehicleType'),registrationNumber:value(vehicle,'registrationNumber'),capacityQuantity:Number(value(vehicle,'capacityQuantity')),capacityUnit:value(vehicle,'capacityUnit'),availabilityStatus:vehicle.availabilityStatus==='AVAILABLE'?'UNAVAILABLE':'AVAILABLE',details:value(vehicle,'details')}})}>{vehicle.availabilityStatus==='AVAILABLE'?'Mark unavailable':'Mark available'}</button></article>)}</div>:<div className="empty-state"><h3>No vehicles yet</h3><p>Add a vehicle with its rated cargo capacity to receive suitable orders.</p></div>}</section>
    <section id="assignments" className="transport-section"><h2>Incoming assignments</h2>{assignments.isPending?<p>Loading assignments…</p>:assignments.error?<p role="alert">{assignments.error.message}</p>:assignments.data?.some(assignment=>value(assignment,'status')==='PROPOSED')?<div className="data-grid">{assignments.data.filter(assignment=>value(assignment,'status')==='PROPOSED').map(assignment=><article className="data-card" key={value(assignment,'id')}><span className="status-pill">{value(assignment,'status')}</span><h3>Order {value(assignment,'orderNumber')}</h3><p>{value(assignment,'cargoQuantity')} {value(assignment,'unit')} · freight {money(assignment.agreedCharge)} ({value(assignment,'payerParty')} pays)</p>{assignment.payerParty==='BUYER'&&!assignment.buyerFreightApprovedAt&&<p className="form-error">Waiting for buyer to approve the freight charge.</p>}<p>Shipment status: {value(assignment,'shipmentStatus')}</p><Link className="button button-outline" to={`/shipments/${value(assignment,'shipmentId')}`}>Open shipment</Link><form className="inline-otp" onSubmit={event=>{event.preventDefault();const code=String(new FormData(event.currentTarget).get('code'));accept.mutate({id:value(assignment,'id'),code})}}><label>Seller’s assignment confirmation code<input name="code" inputMode="numeric" pattern="[0-9]{4,8}" required /></label><button className="button button-primary">Accept with OTP</button><button type="button" className="button button-outline" onClick={()=>reject.mutate(value(assignment,'id'))}>Reject</button></form></article>)}</div>:<div className="empty-state"><h3>No pending transport proposals</h3><p>Confirmed transport offers that await your decision will appear here.</p></div>}</section>
    <section id="shipments" className="transport-section"><h2>Active deliveries</h2>{assignments.isPending?<p>Loading deliveries…</p>:assignments.error?<p role="alert">{assignments.error.message}</p>:assignments.data?.some(assignment=>['ASSIGNED','PICKED_UP','IN_TRANSIT'].includes(value(assignment,'shipmentStatus')))?<div className="data-grid">{assignments.data.filter(assignment=>['ASSIGNED','PICKED_UP','IN_TRANSIT'].includes(value(assignment,'shipmentStatus'))).map(assignment=><article className="data-card" key={value(assignment,'id')}><span className="status-pill">{value(assignment,'shipmentStatus')}</span><h3>Order {value(assignment,'orderNumber')}</h3><p>{value(assignment,'cargoQuantity')} {value(assignment,'unit')} · freight {money(assignment.agreedCharge)}</p><Link className="button button-primary" to={`/shipments/${value(assignment,'shipmentId')}`}>Open delivery</Link></article>)}</div>:<div className="empty-state"><h3>No active deliveries</h3><p>Deliveries appear here after assignment confirmation and stay visible while in transit.</p></div>}</section>
    {(accept.error||reject.error)&&<p role="alert" className="form-error">{(accept.error||reject.error)?.message}</p>}
  </Frame>
}

function SellerTransportWorkspace() {
  const client=useQueryClient()
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser})
  const user=session.data as User|null
  const orders=useApiQuery<Row[]>('orders','/api/v1/orders')
  const [orderId,setOrderId]=useState('')
  const selected=orders.data?.find(order=>value(order,'id')===orderId)
  const transporters=useApiQuery<Row[]>('transporter-search',`/api/v1/transporters/search?orderId=${orderId}`,Boolean(orderId))
  const [selectedVehicle,setSelectedVehicle]=useState<Row|undefined>()
  const proposal=useMutation({mutationFn:(body:Row)=>apiRequest<Row>(`/api/v1/orders/${orderId}/transport-assignment`,{method:'POST',body:JSON.stringify(body)}),onSuccess:()=>{client.invalidateQueries({queryKey:['orders']});transporters.refetch();setSelectedVehicle(undefined)}})
  return <Frame title="Find transport for an order" intro="Discover transporters by the pickup district and confirmed cargo size. Contact an eligible transporter by phone to agree separate freight terms.">
    <section className="filter-bar"><label>Confirmed order<select value={orderId} onChange={event=>{setOrderId(event.target.value);setSelectedVehicle(undefined);proposal.reset()}}><option value="">Choose an order</option>{orders.data?.filter(row=>['CONFIRMED','TRANSPORT_PENDING'].includes(value(row,'status'))&&String(row.sellerId)===String(user?.id)).map(row=><option key={value(row,'id')} value={value(row,'id')}>#{value(row,'orderNumber')} · {value(row,'listingTitle')} · {value(row,'quantity')} {value(row,'unit')}</option>)}</select></label></section>
    {orders.error&&<p role="alert">{orders.error.message}</p>}{selected&&<><h2>Suitable transporters</h2>{transporters.isPending?<p>Searching served areas and vehicle capacity…</p>:transporters.error?<p role="alert" className="form-error">{transporters.error.message}</p>:transporters.data?.length?<div className="data-grid">{transporters.data.map(item=><article className="data-card" key={value(item,'vehicleId')}><span className="status-pill">AVAILABLE</span><h3>{value(item,'transporterName')}</h3><p>{value(item,'vehicleType')} · {value(item,'registrationNumber')}</p><p>Capacity: {value(item,'capacityQuantity')} {value(item,'capacityUnit')} ({value(item,'capacityKg')} kg)</p><p>Serves {value(item,'district')}, {value(item,'state')}</p><p>{value(item,'details','Vehicle details not supplied')}</p>{item.contactPhone?<a className="button button-outline" href={`tel:${value(item,'contactPhone')}`}>Call {value(item,'contactPhone')}</a>:<p>Phone contact is not listed.</p>}<button className="button button-primary" onClick={()=>setSelectedVehicle(item)}>Record agreed transport terms</button></article>)}</div>:<div className="empty-state"><h3>No suitable vehicles found</h3><p>Check the order pickup area, cargo quantity and transporter availability.</p></div>}</>}
    {selectedVehicle&&selected&&<section className="form-card transport-proposal"><h2>Transport proposal for {value(selected,'orderNumber')}</h2><p>Freight is recorded separately from the produce amount ({money(selected.produceAmount)}).</p><form className="transport-form" onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);proposal.mutate({transporterUserId:Number(selectedVehicle.transporterUserId),vehicleId:Number(selectedVehicle.vehicleId),cargoQuantity:Number(selected.quantity),unit:value(selected,'unit'),pickupAddress:data.get('pickupAddress'),deliveryAddress:data.get('deliveryAddress'),pickupLatitude:data.get('pickupLatitude')?Number(data.get('pickupLatitude')):null,pickupLongitude:data.get('pickupLongitude')?Number(data.get('pickupLongitude')):null,deliveryLatitude:data.get('deliveryLatitude')?Number(data.get('deliveryLatitude')):null,deliveryLongitude:data.get('deliveryLongitude')?Number(data.get('deliveryLongitude')):null,expectedPickupAt:new Date(String(data.get('expectedPickupAt'))).toISOString(),expectedDeliveryAt:new Date(String(data.get('expectedDeliveryAt'))).toISOString(),agreedCharge:Number(data.get('agreedCharge')),payerParty:data.get('payerParty')})}}>
      <label>Pickup address<input name="pickupAddress" required defaultValue="Farm pickup point" maxLength={300}/></label><label>Delivery address<input name="deliveryAddress" required defaultValue={value(selected,'deliveryAddress')} maxLength={300}/></label><label>Pickup latitude (optional)<input name="pickupLatitude" type="number" min="-90" max="90" step="0.000001" placeholder="-90 to 90"/></label><label>Pickup longitude (optional)<input name="pickupLongitude" type="number" min="-180" max="180" step="0.000001" placeholder="-180 to 180"/></label><label>Delivery latitude (optional)<input name="deliveryLatitude" type="number" min="-90" max="90" step="0.000001" placeholder="-90 to 90"/></label><label>Delivery longitude (optional)<input name="deliveryLongitude" type="number" min="-180" max="180" step="0.000001" placeholder="-180 to 180"/></label><label>Expected pickup<input name="expectedPickupAt" type="datetime-local" required defaultValue={localFuture(2)}/></label><label>Expected delivery<input name="expectedDeliveryAt" type="datetime-local" required defaultValue={localFuture(6)}/></label><label>Agreed freight charge (₹)<input name="agreedCharge" type="number" min="0" step="0.01" required defaultValue="0"/></label><label>Freight payer<select name="payerParty"><option>SELLER</option><option>BUYER</option></select></label><button className="button button-primary" disabled={proposal.isPending}>Create proposal</button><button type="button" className="button button-outline" onClick={()=>setSelectedVehicle(undefined)}>Cancel</button>
    </form>{proposal.error&&<p role="alert" className="form-error">{proposal.error.message}</p>}</section>}
    {proposal.data&&<p className="success-note" role="status">Transport proposal created. <Link to={`/shipments/${value(proposal.data,'shipmentId')}`}>Open shipment</Link> to issue the assignment OTP.</p>}
    <OrdersAndTracking />
  </Frame>
}

function OrdersAndTracking() {
  const orders=useApiQuery<Row[]>('transport-orders','/api/v1/orders')
  return <section className="transport-section"><h2>Orders and shipments</h2>{orders.isPending?<p>Loading orders…</p>:orders.error?<p role="alert" className="form-error">{orders.error.message}</p>:orders.data?.filter(order=>['CONFIRMED','TRANSPORT_PENDING','TRANSPORT_ASSIGNED','IN_TRANSIT','DELIVERED'].includes(value(order,'status'))).map(order=><article className="data-card compact-card" key={value(order,'id')}><span className="status-pill">{value(order,'status')}</span><h3>#{value(order,'orderNumber')} · {value(order,'listingTitle')}</h3><p>Produce: {money(order.produceAmount)} · Freight: {order.transportCharge==null?'not recorded':money(order.transportCharge)}</p><Link className="button button-outline" to={`/orders/${value(order,'id')}`}>Order details</Link><OrderShipmentLinks orderId={value(order,'id')} /></article>)}</section>
}

function OrderShipmentLinks({orderId}:{orderId:string}) {
  const assignments=useApiQuery<Row[]>(`transport-history-${orderId}`,`/api/v1/orders/${orderId}/transport-assignments`)
  if(assignments.isPending)return <p>Loading shipment history…</p>
  if(assignments.error)return <p role="alert" className="form-error">{assignments.error.message}</p>
  return <div className="page-actions">{assignments.data?.map(assignment=><Link className="button button-outline" key={value(assignment,'id')} to={`/shipments/${value(assignment,'shipmentId')}`}>Shipment {value(assignment,'shipmentId')} · {value(assignment,'shipmentStatus')}</Link>)}</div>
}

export function ShipmentPage() {
  const { id='' }=useParams()
  const client=useQueryClient()
  const shipment=useApiQuery<Row>(`shipment-${id}`,`/api/v1/shipments/${id}`,Boolean(id),5_000)
  const positions=useApiQuery<Row>(`shipment-locations-${id}`,`/api/v1/shipments/${id}/locations`,Boolean(id),10_000)
  const userQuery=useQuery({queryKey:['session'],queryFn:getCurrentUser})
  const user=userQuery.data as User|null
  const isTransporter=Boolean(user?.roles.includes('TRANSPORTER')&&String(shipment.data?.transporterUserId)===String(user.id))
  const seller=Boolean(user?.roles.includes('SELLER')&&String(shipment.data?.seller_id)===String(user.id))
  const buyer=Boolean(user?.roles.includes('BUYER')&&String(shipment.data?.buyer_id)===String(user.id))
  const [issuedCode,setIssuedCode]=useState('')
  const [gpsMessage,setGpsMessage]=useState('')
  const [watchingShipment,setWatchingShipment]=useState('')
  const [simulationStep,setSimulationStep]=useState(0)
  const issue=useMutation({mutationFn:(stage:string)=>apiRequest<Row>(`/api/v1/shipments/${id}/otp/issue`,{method:'POST',body:JSON.stringify({stage})}),onSuccess:data=>setIssuedCode(String(data.code))})
  const verify=useMutation({mutationFn:({stage,code}:{stage:string;code:string})=>apiRequest<Row>(`/api/v1/shipments/${id}/otp/verify`,{method:'POST',body:JSON.stringify({stage,code})}),onSuccess:()=>{setIssuedCode('');client.invalidateQueries({queryKey:[`shipment-${id}`]});client.invalidateQueries({queryKey:[`shipment-locations-${id}`]})}})
  const transit=useMutation({mutationFn:()=>apiRequest(`/api/v1/shipments/${id}/transit`,{method:'POST',body:'{}'}),onSuccess:()=>client.invalidateQueries({queryKey:[`shipment-${id}`]})})
  const simulate=useMutation({mutationFn:(step:number)=>{const start={lat:Number(shipment.data?.pickupLatitude),lng:Number(shipment.data?.pickupLongitude)},end={lat:Number(shipment.data?.destinationLatitude),lng:Number(shipment.data?.destinationLongitude)};const t=step/4;return apiRequest(`/api/v1/shipments/${id}/simulate-location`,{method:'POST',body:JSON.stringify({latitude:start.lat+(end.lat-start.lat)*t,longitude:start.lng+(end.lng-start.lng)*t,accuracyM:25,observedAt:new Date().toISOString()})})},onSuccess:()=>client.invalidateQueries({queryKey:[`shipment-locations-${id}`]})})
  const approval=useMutation({mutationFn:(a:Row)=>apiRequest(`/api/v1/transport-assignments/${value(a,'assignmentId')}/buyer-freight-approval`,{method:'POST',body:JSON.stringify({approvedAmount:Number(a.agreedCharge)})}),onSuccess:()=>client.invalidateQueries({queryKey:[`shipment-${id}`]})})
  const location=positions.data?.current as Row|undefined
  const start={lat:Number(shipment.data?.pickupLatitude),lng:Number(shipment.data?.pickupLongitude)}
  const destination={lat:Number(shipment.data?.destinationLatitude),lng:Number(shipment.data?.destinationLongitude)}
  const tracking=Boolean(positions.data?.trackingActive)
  const watching=watchingShipment===id
  const canMap=location&&Number.isFinite(Number(location.latitude))
  useEffect(()=>{
    if(!watching||!tracking||!navigator.geolocation)return
    const watchId=navigator.geolocation.watchPosition(position=>{
      apiRequest(`/api/v1/shipments/${id}/locations`,{method:'POST',body:JSON.stringify({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracyM:position.coords.accuracy,observedAt:new Date(position.timestamp).toISOString()})}).then(()=>{setGpsMessage('Real GPS update saved.');client.invalidateQueries({queryKey:[`shipment-locations-${id}`]})}).catch(error=>setGpsMessage(error instanceof Error?error.message:'Location update failed.'))
    },error=>{setGpsMessage(error.code===1?'Location permission was denied. Enable location access and try again.':'Location is unavailable; simulated demo tracking may be used.');setWatchingShipment('')},{enableHighAccuracy:true,timeout:15000,maximumAge:10000})
    return ()=>navigator.geolocation.clearWatch(watchId)
  },[watching,tracking,id,client])
  return <Frame title={shipment.data?`Shipment ${id}`:'Shipment tracking'} intro="Track verified hand-offs and shipment movement. Only the order parties and assigned transporter can view this shipment.">
    {shipment.isPending?<p>Loading shipment…</p>:shipment.error?<p role="alert" className="form-error">{shipment.error.message}</p>:shipment.data&&<>
      <div className="shipment-summary"><span className="status-pill">{value(shipment.data,'status')}</span><p>Order #{value(shipment.data,'orderNumber','—')} · Assignment {value(shipment.data,'assignmentId')}</p><p>Vehicle {value(shipment.data,'vehicleType','')} {value(shipment.data,'registrationNumber','')}</p><p>Freight {money(shipment.data.agreedCharge)} paid by {value(shipment.data,'payerParty')}</p></div>
      {buyer&&shipment.data.payerParty==='BUYER'&&!shipment.data.buyerFreightApprovedAt&&<button className="button button-primary" onClick={()=>approval.mutate(shipment.data!)}>Approve freight {money(shipment.data.agreedCharge)}</button>}{approval.error&&<p role="alert" className="form-error">{approval.error.message}</p>}
      <section className="shipment-timeline"><h2>Shipment timeline</h2>{Array.isArray(shipment.data.timeline)?(shipment.data.timeline as Row[]).map((item,index)=><div className="timeline-step" key={`${value(item,'status')}-${index}`}><span className="timeline-dot"/><div><strong>{value(item,'status').replaceAll('_',' ')}</strong><time>{item.changedAt?new Date(String(item.changedAt)).toLocaleString():'Pending'}</time></div></div>):<p>Shipment state: {value(shipment.data,'status')}</p>}</section>
      <section className="shipment-actions"><h2>Verification checkpoints</h2>
        {seller&&value(shipment.data,'status')==='PENDING'&&<button className="button button-outline" onClick={()=>issue.mutate('TRANSPORTER_ASSIGNMENT')}>Issue assignment OTP</button>}
        {seller&&value(shipment.data,'status')==='ASSIGNED'&&<button className="button button-outline" onClick={()=>issue.mutate('PICKUP')}>Issue pickup OTP</button>}
        {buyer&&value(shipment.data,'status')==='IN_TRANSIT'&&<button className="button button-outline" onClick={()=>issue.mutate('DELIVERY')}>Issue delivery OTP</button>}
        {issuedCode&&<div className="issued-otp" role="status"><strong>Show this code once to the assigned transporter:</strong><output>{issuedCode}</output><button className="button button-quiet" onClick={()=>setIssuedCode('')}>Hide code</button></div>}
        {isTransporter&&<><form className="inline-otp" onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);verify.mutate({stage:String(data.get('stage')),code:String(data.get('code'))})}}><label>Checkpoint<select name="stage"><option value="TRANSPORTER_ASSIGNMENT">Assignment confirmation</option><option value="PICKUP">Physical pickup</option><option value="DELIVERY">Final delivery</option></select></label><label>Code<input name="code" inputMode="numeric" pattern="[0-9]{4,8}" required /></label><button className="button button-primary">Verify code</button></form>{value(shipment.data,'status')==='PICKED_UP'&&<button className="button button-outline" onClick={()=>transit.mutate()}>Start transit</button>}{tracking&&<button className="button button-primary" onClick={()=>{if(!navigator.geolocation){setGpsMessage('This browser does not provide geolocation.');return}setWatchingShipment(watching?'':id)}}>{watching?'Stop real GPS sharing':'Start real GPS sharing'}</button>}</>}
        {(issue.error||verify.error||transit.error)&&<p role="alert" className="form-error">{(issue.error||verify.error||transit.error)?.message}</p>}{gpsMessage&&<p role="status">{gpsMessage}</p>}
        {isTransporter&&tracking&&positions.data?.simulationEnabled===true&&shipment.data.pickupLatitude!=null&&shipment.data.destinationLatitude!=null&&<button className="button button-outline" onClick={()=>{const next=simulationStep>=4?1:simulationStep+1;setSimulationStep(next);simulate.mutate(next)}}>Advance labelled simulated route ({simulationStep}/4)</button>}{simulate.error&&<p role="alert" className="form-error">{simulate.error.message}</p>}
      </section>
      <section className="transport-section"><h2>Live shipment map</h2>{canMap?<TrackingMap current={[Number(location.latitude),Number(location.longitude)]} pickup={Number.isFinite(start.lat)?[start.lat,start.lng]:undefined} destination={Number.isFinite(destination.lat)?[destination.lat,destination.lng]:undefined}/>:<div className="empty-state"><h3>No location received yet</h3><p>Tracking starts after verified pickup. Real GPS needs permission and a supported secure context. Map tiles require an internet connection.</p></div>}{location&&<p className="location-meta"><span className={`status-pill ${location.source==='SIMULATED'?'status-simulated':''}`}>{value(location,'source')}</span> {location.source==='SIMULATED'?'DEMO POSITION · not a real GPS observation':'Device GPS'} · observed {new Date(String(location.observedAt)).toLocaleString()} · {positions.data?.stale?'Last update is stale':'Current update'}</p>}{positions.error&&<p role="alert" className="form-error">{positions.error.message}</p>}</section>
    </>}
  </Frame>
}

function TrackingMap({current,pickup,destination}:{current:[number,number];pickup?:[number,number];destination?:[number,number]}) {
  const [tilesFailed,setTilesFailed]=useState(false)
  const [currentLatitude,currentLongitude]=current
  const pickupLatitude=pickup?.[0]
  const pickupLongitude=pickup?.[1]
  const destinationLatitude=destination?.[0]
  const destinationLongitude=destination?.[1]
  const points=useMemo<LatLngExpression[]>(()=>{
    const result:LatLngExpression[]=[[currentLatitude,currentLongitude]]
    if(pickupLatitude!==undefined&&pickupLongitude!==undefined)result.push([pickupLatitude,pickupLongitude])
    if(destinationLatitude!==undefined&&destinationLongitude!==undefined)result.push([destinationLatitude,destinationLongitude])
    return result
  },[currentLatitude,currentLongitude,pickupLatitude,pickupLongitude,destinationLatitude,destinationLongitude])
  return <div className="tracking-map-wrap">{tilesFailed&&<p className="map-warning">Map tiles are unavailable. Coordinates and persisted shipment status remain available.</p>}<MapContainer center={current} zoom={7} scrollWheelZoom={false} className="tracking-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" eventHandlers={{tileerror:()=>setTilesFailed(true)}}/><Marker position={current} icon={L.divIcon({className:'shipment-marker',html:'<span></span>',iconSize:[24,24],iconAnchor:[12,12]})}><Popup>Latest persisted position</Popup></Marker>{pickup&&<Marker position={pickup}><Popup>Pickup</Popup></Marker>}{destination&&<Marker position={destination}><Popup>Delivery</Popup></Marker>}<MapFit points={points}/></MapContainer></div>
}
function MapFit({points}:{points:LatLngExpression[]}) {const map=useMap();useEffect(()=>{if(points.length>1)map.fitBounds(new L.LatLngBounds(points),{padding:[24,24]})},[points,map]);return null}
