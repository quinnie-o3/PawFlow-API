import {
  ACTIVE_BOOKING_STATUSES,
  type BookingStatus,
  isActiveBookingStatus,
} from './booking-status';

describe('booking-status', () => {
  it('treats exactly PENDING_CONFIRMATION and CONFIRMED as active', () => {
    expect(ACTIVE_BOOKING_STATUSES).toEqual(['PENDING_CONFIRMATION', 'CONFIRMED']);
  });

  it.each<[BookingStatus, boolean]>([
    ['PENDING_CONFIRMATION', true],
    ['CONFIRMED', true],
    ['REJECTED', false],
    ['COMPLETED', false],
    ['CANCELLED', false],
    ['NO_SHOW', false],
  ])('isActiveBookingStatus(%s) -> %s', (status, expected) => {
    expect(isActiveBookingStatus(status)).toBe(expected);
  });
});
