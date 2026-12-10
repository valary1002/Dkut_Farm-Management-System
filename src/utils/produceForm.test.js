import { readProduceFormChange } from './produceForm'

describe('produce editor event snapshots', () => {
  test.each([
    [{ name: 'name', type: 'text', value: 'Tomatoes' }, { name: 'name', value: 'Tomatoes' }],
    [{ name: 'price', type: 'number', value: '35.50' }, { name: 'price', value: '35.50' }],
    [{ name: 'category', type: 'select-one', value: 'Vegetables' }, { name: 'category', value: 'Vegetables' }],
    [{ name: 'published', type: 'checkbox', value: 'on', checked: false }, { name: 'published', value: false }],
  ])('snapshots %s synchronously', (target, expected) => {
    const event = { target }
    const change = readProduceFormChange(event)
    event.target = null
    expect(change).toEqual(expected)
  })

  test('ignores a missing event target', () => {
    expect(readProduceFormChange({ target: null })).toBeNull()
  })
})