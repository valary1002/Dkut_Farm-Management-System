import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'

function Deliveries() {
  const [deliveries, setDeliveries] = useState([])
  const [orders, setOrders] = useState([])
  const [orderId, setOrderId] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { Promise.all([apiRequest('/deliveries'), apiRequest('/orders')]).then(([deliveryRows, orderRows]) => { setDeliveries(deliveryRows); setOrders(orderRows) }).catch((requestError) => setError(requestError.message)) }, [])
  const createDelivery = async (event) => { event.preventDefault(); try { const created = await apiRequest(`/deliveries/orders/${orderId}`, { method: 'POST', body: JSON.stringify({ deliveryAddress, assignedTo }) }); const order = orders.find((item) => item.id === orderId); setDeliveries((items) => [...items, { id: created.id, orderId, deliveryAddress: deliveryAddress || order?.deliveryAddress, assignedTo, deliveryStatus: 'PENDING' }]); setOrderId(''); setDeliveryAddress(''); setAssignedTo('') } catch (requestError) { setError(requestError.message) } }

  return (
    <>
      <PageTitle>Delivery Management</PageTitle>
      {error && <p className="mb-4 text-red-600">{error}</p>}
      <form className="grid gap-3 p-4 mb-6 bg-white rounded-lg shadow-md dark:bg-gray-800 md:grid-cols-4" onSubmit={createDelivery}><select required value={orderId} onChange={(event) => setOrderId(event.target.value)}><option value="">Select order</option>{orders.map((order) => <option key={order.id} value={order.id}>#{order.id}</option>)}</select><input required className="p-2 border rounded" placeholder="Delivery address" value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} /><input className="p-2 border rounded" placeholder="Assigned to" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} /><button className="px-4 py-2 text-white bg-green-600 rounded" type="submit">Create delivery</button></form>
      <div className="grid gap-3 sm:grid-cols-2">{deliveries.map((delivery) => <article key={delivery.id} className="dkut-panel min-w-0 p-4"><div className="flex items-start justify-between gap-3"><strong>Order #{String(delivery.orderId).slice(-8)}</strong><span className="text-xs font-semibold">{delivery.deliveryStatus}</span></div><p className="mt-2 break-words text-sm text-gray-600 dark:text-gray-300">{delivery.deliveryAddress}</p><p className="mt-1 text-xs text-gray-500">Assigned to: {delivery.assignedTo || 'Unassigned'}</p><Link className="mt-3 inline-block text-sm font-bold text-primary-700 underline dark:text-primary-300" to={`/app/orders?orderId=${delivery.orderId}`}>Open order and delivery actions</Link></article>)}</div>
    </>
  )
}

export default Deliveries
