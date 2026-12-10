import React, { useState, useEffect, useCallback } from 'react'

import PageTitle from '../components/Typography/PageTitle'
import InfoCard from '../components/Cards/InfoCard'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  TableFooter,
  Badge,
  Pagination,
  Input,
  Label,
  Select,
} from '@windmill/react-ui'
import { SearchIcon, MoneyIcon, CartIcon, ChartsIcon } from '../icons'
import { apiRequest } from '../utils/api'

// Sales data with realistic dummy transactions
const initialSalesData = [
  {
    id: 'SALE001',
    produceId: 'PROD001',
    produceName: 'Tomatoes',
    quantitySold: 5,
    unit: 'kg',
    customer: 'John Kipchoge',
    unitPrice: 50,
    totalAmount: 250,
    status: 'completed',
    date: '2026-08-31',
    time: '14:30',
  },
  {
    id: 'SALE002',
    produceId: 'PROD002',
    produceName: 'Maize',
    quantitySold: 10,
    unit: 'kg',
    customer: 'Mary Wanjiru',
    unitPrice: 45,
    totalAmount: 450,
    status: 'completed',
    date: '2026-08-31',
    time: '15:00',
  },
  {
    id: 'SALE003',
    produceId: 'PROD003',
    produceName: 'Bananas',
    quantitySold: 3,
    unit: 'bunches',
    customer: 'Peter Koech',
    unitPrice: 200,
    totalAmount: 600,
    status: 'completed',
    date: '2026-08-31',
    time: '10:15',
  },
  {
    id: 'SALE004',
    produceId: 'PROD001',
    produceName: 'Tomatoes',
    quantitySold: 8,
    unit: 'kg',
    customer: 'Grace Mutua',
    unitPrice: 50,
    totalAmount: 400,
    status: 'completed',
    date: '2026-08-30',
    time: '16:45',
  },
  {
    id: 'SALE005',
    produceId: 'PROD007',
    produceName: 'Beans',
    quantitySold: 6,
    unit: 'kg',
    customer: 'Samuel Kipketer',
    unitPrice: 120,
    totalAmount: 720,
    status: 'completed',
    date: '2026-08-30',
    time: '12:30',
  },
  {
    id: 'SALE006',
    produceId: 'PROD006',
    produceName: 'Milk',
    quantitySold: 15,
    unit: 'liters',
    customer: 'Angela Ndirangu',
    unitPrice: 60,
    totalAmount: 900,
    status: 'completed',
    date: '2026-08-30',
    time: '09:00',
  },
  {
    id: 'SALE007',
    produceId: 'PROD008',
    produceName: 'Apples',
    quantitySold: 4,
    unit: 'kg',
    customer: 'David Kipchoge',
    unitPrice: 350,
    totalAmount: 1400,
    status: 'completed',
    date: '2026-08-29',
    time: '14:20',
  },
  {
    id: 'SALE008',
    produceId: 'PROD004',
    produceName: 'Coffee Beans',
    quantitySold: 2,
    unit: 'kg',
    customer: 'Faith Chemeli',
    unitPrice: 800,
    totalAmount: 1600,
    status: 'completed',
    date: '2026-08-29',
    time: '11:10',
  },
  {
    id: 'SALE009',
    produceId: 'PROD001',
    produceName: 'Tomatoes',
    quantitySold: 3,
    unit: 'kg',
    customer: 'Robert Kiplagat',
    unitPrice: 50,
    totalAmount: 150,
    status: 'completed',
    date: '2026-08-28',
    time: '15:50',
  },
  {
    id: 'SALE010',
    produceId: 'PROD002',
    produceName: 'Maize',
    quantitySold: 20,
    unit: 'kg',
    customer: 'Alice Mwangi',
    unitPrice: 45,
    totalAmount: 900,
    status: 'completed',
    date: '2026-08-28',
    time: '13:40',
  },
]

function Sales() {
  void initialSalesData
  const [sales, setSales] = useState([])
  const [loadError, setLoadError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedProduce, setSelectedProduce] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [totalSales, setTotalSales] = useState(0)
  const [salesSummary, setSalesSummary] = useState({ revenue: 0, average: 0 })
  const [producesForFilter, setProducesForFilter] = useState([])
  const itemsPerPage = 8

  const loadSales = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(currentPage), limit: String(itemsPerPage), search: searchQuery.trim(), produce: selectedProduce })
      const result = await apiRequest(`/reports/sales?${params.toString()}`, { noCache: true })
      const items = result.items || result || []
      setSales(items.map((item) => ({
      ...item,
      quantitySold: Number(item.quantitySold),
      unitPrice: Number(item.unitPrice),
      totalAmount: Number(item.totalAmount),
      status: item.status.toLowerCase(),
      date: item.createdAt,
      time: item.createdAt,
      })))
      setTotalSales(Number(result.total || items.length))
      setSalesSummary(result.summary || { revenue: items.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0), average: 0 })
      setProducesForFilter(result.produces || [...new Set(items.map((item) => item.produceName))].sort())
      setLoadError('')
    } catch (requestError) { setLoadError(requestError.message) }
  }, [currentPage, searchQuery, selectedProduce])

  useEffect(() => { loadSales() }, [loadSales])

  const filteredSales = sales
  const paginatedSales = sales

  // Calculate sales statistics
  const salesStats = {
    totalSales,
    totalRevenue: Number(salesSummary.revenue || 0),
    averageTransactionValue: Math.round(Number(salesSummary.average || 0)),
    topProduceCount: {},
  }

  // Calculate top selling produce
  sales.forEach((sale) => {
    salesStats.topProduceCount[sale.produceName] =
      (salesStats.topProduceCount[sale.produceName] || 0) + sale.quantitySold
  })

  // Get status badge color
  const getStatusBadgeLayout = (status) => {
    switch (status) {
      case 'completed':
        return 'success'
      case 'pending':
        return 'warning'
      case 'cancelled':
        return 'danger'
      default:
        return 'primary'
    }
  }

  // Format currency
  const formatCurrency = (amount) => {
    return `KES ${amount.toLocaleString('en-US', { minimumFractionDigits: 0 })}`
  }

  return (
    <>
      <PageTitle>Sales Analytics</PageTitle>
      {loadError && <p className="mb-4 text-red-600">{loadError}</p>}

      {/* Summary Cards */}
      <div className="grid gap-6 mb-8 md:grid-cols-2 xl:grid-cols-3">
        <InfoCard title="Total Sales" value={sales.length}>
          <CartIcon className="w-5 h-5 text-blue-500" />
        </InfoCard>
        <InfoCard title="Total Revenue" value={formatCurrency(salesStats.totalRevenue)}>
          <MoneyIcon className="w-5 h-5 text-green-500" />
        </InfoCard>
        <InfoCard title="Avg. Transaction" value={formatCurrency(salesStats.averageTransactionValue)}>
          <ChartsIcon className="w-5 h-5 text-amber-500" />
        </InfoCard>
      </div>

      {/* Header Section */}
      <div className="flex flex-col gap-4 mb-8 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-600 dark:text-gray-300">
            View Sales Transactions
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Track sales, revenue, and customer purchases
          </p>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">Transactions are recorded from successfully paid orders.</p>
      </div>

      {/* Search and Filter Section */}
      <div className="grid gap-4 mb-8 md:grid-cols-2">
        {/* Search Field */}
        <div className="flex items-center">
          <Label className="flex items-center w-full">
            <span className="text-sm font-semibold text-gray-600 dark:text-gray-300 mr-2">
              Search
            </span>
            <div className="relative w-full">
              <Input
                type="text"
                placeholder="Search by produce or customer..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
              />
              <div className="absolute right-3 top-3 text-gray-400">
                <SearchIcon />
              </div>
            </div>
          </Label>
        </div>

        {/* Produce Filter */}
        <div className="flex items-center">
          <Label className="flex items-center w-full">
            <span className="text-sm font-semibold text-gray-600 dark:text-gray-300 mr-2">
              Produce
            </span>
            <Select
              value={selectedProduce}
              onChange={(e) => {
                setSelectedProduce(e.target.value)
                setCurrentPage(1)
              }}
            >
              <option value="">All Produce</option>
              {producesForFilter.map((produce) => (
                <option key={produce} value={produce}>
                  {produce}
                </option>
              ))}
            </Select>
          </Label>
        </div>
      </div>

      {/* Results Info */}
      <div className="mb-4 text-sm text-gray-600 dark:text-gray-400">
        Showing {paginatedSales.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0} to{' '}
        {Math.min(currentPage * itemsPerPage, filteredSales.length)} of {filteredSales.length} sales
        transactions
      </div>

      {/* Sales Table */}
      <TableContainer className="mb-8">
        <Table>
          <TableHeader>
            <TableRow>
              <TableCell>Sale ID</TableCell>
              <TableCell>Produce</TableCell>
              <TableCell>Quantity</TableCell>
              <TableCell>Customer</TableCell>
              <TableCell>Unit Price</TableCell>
              <TableCell>Total Amount</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Date & Time</TableCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedSales.length > 0 ? (
              paginatedSales.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <span className="text-sm font-semibold">{item.id}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{item.produceName}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">
                      {item.quantitySold} {item.unit}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{item.customer}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm font-semibold">{formatCurrency(item.unitPrice)}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm font-bold text-green-600 dark:text-green-400">
                      {formatCurrency(item.totalAmount)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge type={getStatusBadgeLayout(item.status)}>
                      {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-gray-600 dark:text-gray-400">
                      {item.date} {item.time}
                    </span>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan="8" className="text-center py-8">
                  <span className="text-gray-600 dark:text-gray-400">No sales found</span>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <TableFooter>
          <Pagination
            totalResults={totalSales}
            resultsPerPage={itemsPerPage}
            label="Table navigation"
            onChange={(p) => setCurrentPage(p)}
          />
        </TableFooter>
      </TableContainer>

      {/* Information Section */}
      <div className="p-6 bg-white rounded-lg shadow-md dark:bg-gray-800">
        <h3 className="mb-4 text-lg font-semibold text-gray-600 dark:text-gray-300">
          Sales Integration Notes
        </h3>
        <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-400">
          <li>
            ✓ <strong>Real-time Tracking:</strong> All sales are recorded with timestamp and
            customer details
          </li>
          <li>
            ✓ <strong>Revenue Calculation:</strong> Automatically calculates total amount (Quantity
            × Unit Price)
          </li>
          <li>
            ✓ <strong>Inventory Connection:</strong> Sales will reduce inventory when backend is
            connected
          </li>
          <li>
            ✓ <strong>Produce Tracking:</strong> Links each sale to specific produce items for
            analytics
          </li>
          <li>
            <span role="img" aria-label="information">💡</span> Use "Record New Sale" to simulate customer purchases. In production, this will
            automatically deduct from inventory.
          </li>
        </ul>
      </div>
    </>
  )
}

export default Sales
