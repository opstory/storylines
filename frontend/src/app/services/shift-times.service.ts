import { Injectable } from '@angular/core';

export interface ShiftTimes {
  fromDate: Date;
  toDate: Date;
}

@Injectable({
  providedIn: 'root',
})
export class ShiftTimesService {
  /**
   * Calculates the current shift times based on the current hour.
   * Shifts are divided into:
   * - Night: 0:00 - 6:00
   * - Morning: 6:00 - 18:00
   * - Evening: 18:00 - 24:00
   */
  getCurrentShiftTimes(): ShiftTimes {
    const now = new Date();
    const currentHour = now.getHours();

    const shiftConfigs = [
      { name: 'Night', start: 0, end: 8 },
      { name: 'Morning', start: 8, end: 17 },
      { name: 'Evening', start: 17, end: 24 },
    ];

    const currentConfig =
      shiftConfigs.find(cfg => currentHour >= cfg.start && currentHour < cfg.end) ||
      shiftConfigs[shiftConfigs.length - 1];

    const shiftStart = currentConfig.start;
    const shiftEnd = currentConfig.end;

    const fromDate = new Date();
    fromDate.setHours(shiftStart, 0, 0, 0);

    const toDate = new Date();
    if (shiftEnd === 24) {
      // For the evening shift, end time is midnight of the next day
      toDate.setDate(toDate.getDate() + 1);
      toDate.setHours(0, 0, 0, 0);
    } else {
      toDate.setHours(shiftEnd, 0, 0, 0);
    }

    return { fromDate, toDate };
  }
}
