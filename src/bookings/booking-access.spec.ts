import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import {
  assertBookingManagedByProvider,
  assertBookingOwnedByCustomer,
  BOOKING_NOT_FOUND,
  findLockedBooking,
  findLockedCustomerBooking,
  findLockedProviderBooking,
} from './booking-access';
import { Booking } from './entities/booking.entity';

describe('booking-access', () => {
  const booking = { id: '20', customerId: '10', providerId: '1' } as Booking;
  const notFound = new NotFoundException(BOOKING_NOT_FOUND);

  let found: Booking | null;
  let queryBuilder: {
    setLock: jest.Mock;
    where: jest.Mock;
    getOne: jest.Mock;
  };
  let manager: { getRepository: jest.Mock };

  beforeEach(() => {
    found = booking;
    queryBuilder = {
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn(() => Promise.resolve(found)),
    };
    manager = {
      getRepository: jest.fn(() => ({
        createQueryBuilder: jest.fn(() => queryBuilder),
      })),
    };
  });

  const em = () => manager as unknown as EntityManager;

  describe('findLockedBooking', () => {
    it('locks the booking row FOR UPDATE through the given manager', async () => {
      await expect(findLockedBooking(em(), '20')).resolves.toBe(booking);

      expect(manager.getRepository).toHaveBeenCalledWith(Booking);
      expect(queryBuilder.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(queryBuilder.where).toHaveBeenCalledWith(
        'booking.id = :bookingId',
        { bookingId: '20' },
      );
    });

    it('returns 404 for a missing booking', async () => {
      found = null;

      await expect(findLockedBooking(em(), '20')).rejects.toThrow(notFound);
    });
  });

  describe('ownership assertions (C-01)', () => {
    it('accepts the owning customer and the managing provider', () => {
      expect(() => assertBookingOwnedByCustomer(booking, '10')).not.toThrow();
      expect(() => assertBookingManagedByProvider(booking, '1')).not.toThrow();
    });

    it("hides another customer's booking behind the missing-booking 404", () => {
      expect(() => assertBookingOwnedByCustomer(booking, '11')).toThrow(notFound);
    });

    it("hides another provider's booking behind the missing-booking 404", () => {
      expect(() => assertBookingManagedByProvider(booking, '2')).toThrow(notFound);
    });
  });

  describe('combined lookups', () => {
    it('findLockedCustomerBooking returns the caller-owned booking', async () => {
      await expect(findLockedCustomerBooking(em(), '20', '10')).resolves.toBe(
        booking,
      );
    });

    it('findLockedProviderBooking returns the provider-managed booking', async () => {
      await expect(findLockedProviderBooking(em(), '20', '1')).resolves.toBe(
        booking,
      );
    });

    it.each([
      ['a missing booking', null, '10', '1'],
      ['a foreign booking', booking, '11', '2'],
    ])('both give the same 404 for %s', async (_label, row, customerId, providerId) => {
      found = row;

      await expect(
        findLockedCustomerBooking(em(), '20', customerId),
      ).rejects.toThrow(notFound);
      await expect(
        findLockedProviderBooking(em(), '20', providerId),
      ).rejects.toThrow(notFound);
    });
  });
});
