import { Pipe, PipeTransform } from '@angular/core';

/** A user id as shown to people: "toto@tata.com" becomes "toto", other ids are left as is. */
@Pipe({
  name: 'userName',
  standalone: true,
})
export class UserNamePipe implements PipeTransform {
  transform(userId: string | null | undefined): string {
    if (!userId) return '';
    const at = userId.indexOf('@');
    return at > 0 ? userId.substring(0, at) : userId;
  }
}
