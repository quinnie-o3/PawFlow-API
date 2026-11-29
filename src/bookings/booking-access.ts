import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { Booking } from './entities/booking.entity';

export const BOOKING_NOT_FOUND = 'Booking not found';

/**
 * Booking access rules shared by every service that acts on a single booking
 * (bookings, reviews, complaints, payments).
 *
 * C-01: another customer's or provider's booking is indistinguishable from a
 * missing one, so every failure here is the same 404. Role and staff
 * association failures (403) are decided earlier, by `OwnershipService`.
 */

/**
 * Loads a booking `FOR UPDATE` inside the caller's transaction, so concurrent
 * requests on the same booking serialize. 404 when it does not exist.
 *
 * Lock order: booking first, then provider / slot rows. No path locks a
 * provider and then a booking.
 */
export async function findLockedBooking(
  manager: EntityManager,
  bookingId: string,
): Promise<Booking> {
  const booking = await manager
    .getRepository(Booking)
    .createQueryBuilder('booking')
    .setLock('pessimistic_write')
    .where('booking.id = :bookingId', { bookingId })
    .getOne();

  if (!booking) {
    throw new NotFoundException(BOOKING_NOT_FOUND);
  }

  return booking;
}

/** 404 unless the booking belongs to `customerId`. */
export function assertBookingOwnedByCustomer(
  booking: Pick<Booking, 'customerId'>,
  customerId: string,
): void {
  if (booking.customerId !== customerId) {
    throw new NotFoundException(BOOKING_NOT_FOUND);
  }
}

/** 404 unless the booking was made with `providerId`. */
export function assertBookingManagedByProvider(
  booking: Pick<Booking, 'providerId'>,
  providerId: string,
): void {
  if (booking.providerId !== providerId) {
    throw new NotFoundException(BOOKING_NOT_FOUND);
  }
}

/** `findLockedBooking` + `assertBookingOwnedByCustomer`. */
export async function findLockedCustomerBooking(
  manager: EntityManager,
  bookingId: string,
  customerId: string,
): Promise<Booking> {
  const booking = await findLockedBooking(manager, bookingId);
  assertBookingOwnedByCustomer(booking, customerId);

  return booking;
}

/** `findLockedBooking` + `assertBookingManagedByProvider`. */
export async function findLockedProviderBooking(
  manager: EntityManager,
  bookingId: string,
  providerId: string,
): Promise<Booking> {
  const booking = await findLockedBooking(manager, bookingId);
  assertBookingManagedByProvider(booking, providerId);

  return booking;
}
