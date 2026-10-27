import { Injectable } from '@angular/core';
import { HttpClient, HttpEvent, HttpEventType, HttpRequest } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface Attachment {
  id: string;
  card_id: string;
  filename: string;
  original_filename: string;
  content_type: string;
  file_size: number;
  description?: string;
  uploaded_by?: string;
  uploaded_at: string;
  is_image: boolean;
  has_thumbnail: boolean;
}

export interface UploadProgress {
  type: 'progress' | 'complete';
  progress?: number;
  attachment?: Attachment;
}

@Injectable({
  providedIn: 'root',
})
export class AttachmentService {
  private apiUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  // Upload an attachment to a card
  uploadAttachment(cardId: string, file: File, description?: string): Observable<UploadProgress> {
    const formData = new FormData();
    formData.append('file', file);
    if (description) {
      formData.append('description', description);
    }

    const req = new HttpRequest('POST', `${this.apiUrl}/cards/${cardId}/attachments`, formData, {
      reportProgress: true,
    });

    return this.http.request(req).pipe(
      map(event => {
        if (event.type === HttpEventType.UploadProgress) {
          const progress = Math.round((100 * event.loaded) / (event.total || 1));
          return {
            type: 'progress' as const,
            progress,
          };
        } else if (event.type === HttpEventType.Response) {
          return {
            type: 'complete' as const,
            attachment: event.body as Attachment,
          };
        }
        return { type: 'progress' as const, progress: 0 };
      })
    );
  }

  // Get all attachments for a card
  getAttachments(cardId: string): Observable<Attachment[]> {
    return this.http.get<Attachment[]>(`${this.apiUrl}/cards/${cardId}/attachments`);
  }

  // Get a single attachment's metadata
  getAttachment(attachmentId: string): Observable<Attachment> {
    return this.http.get<Attachment>(`${this.apiUrl}/attachments/${attachmentId}`);
  }

  // Download the original attachment file
  downloadAttachment(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
  }

  // Get a previewable version of an attachment (converts DOCX/PPTX/XLSX/ODS to PDF)
  previewAttachment(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/attachments/${attachmentId}/preview`, {
      responseType: 'blob',
    });
  }

  // Get thumbnail for an image attachment
  getThumbnail(attachmentId: string): string {
    return `${this.apiUrl}/attachments/${attachmentId}/thumbnail`;
  }

  // Get thumbnail as blob (for secure display with Bearer token)
  getThumbnailBlob(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/attachments/${attachmentId}/thumbnail`, {
      responseType: 'blob',
    });
  }

  // Delete an attachment
  deleteAttachment(attachmentId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/attachments/${attachmentId}`);
  }

  // Format file size for display
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  // Get file icon based on content type
  getFileIcon(contentType: string): string {
    if (contentType.startsWith('image/')) return 'image';
    if (contentType.includes('pdf')) return 'picture_as_pdf';
    if (contentType.includes('powerpoint') || contentType.includes('presentation'))
      return 'slideshow';
    if (contentType.includes('word') || contentType.includes('document')) return 'description';
    if (contentType.includes('excel') || contentType.includes('spreadsheet')) return 'grid_on';
    if (contentType.includes('video')) return 'movie';
    if (contentType.includes('audio')) return 'audiotrack';
    if (contentType.includes('zip') || contentType.includes('rar')) return 'archive';
    return 'insert_drive_file';
  }

  // Same mapping as getFileIcon, with RTE design system icon names
  getFileRteIcon(contentType: string): string {
    if (contentType.startsWith('image/')) return 'image';
    if (contentType.includes('pdf')) return 'article';
    if (contentType.includes('powerpoint') || contentType.includes('presentation'))
      return 'view-agenda';
    if (contentType.includes('word') || contentType.includes('document')) return 'article';
    if (contentType.includes('excel') || contentType.includes('spreadsheet')) return 'chart-table';
    if (contentType.includes('video')) return 'video-camera';
    if (contentType.includes('audio')) return 'headphones';
    if (contentType.includes('zip') || contentType.includes('rar')) return 'archive';
    if (contentType.startsWith('text/')) return 'text-snippet';
    return 'draft';
  }
}
