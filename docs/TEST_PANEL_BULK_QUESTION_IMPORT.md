# Test Panel — Bulk Question Import (Phase 1 enhancement)

This enhancement is for the existing standalone Test Panel management workflow. It does not add candidate registration, candidate invitations, candidate attempts, or Trainer scoreboards.

## Supported question sources

- PDF: selectable text is extracted with PDF.js.
- DOCX: text is extracted with Mammoth.
- XLSX / XLS / CSV: rows are imported from a structured question table.
- TXT: text is parsed directly.
- JPG / JPEG / PNG / WEBP: English OCR is performed with Tesseract.js; the original image is attached to the resulting questions when Cloudinary storage is configured.

Each selected file is limited to 10 MB. An import contains at most 200 questions. Each question can hold up to 8 image URLs.

## Recommended spreadsheet columns

Use a header row containing `Question` (or `Prompt`), optional `Type`, `Option A` through `Option H`, `Correct Answer` (or `Answer Key`), `Marks` (or `Points`), and `Explanation`.

For the `Correct Answer` column, use option letters such as `A` or `B`. For multiple-choice questions, separate correct option letters with commas. For short-answer questions, the answer value is stored as a text answer key.

## Import/review behavior

1. The browser extracts text or spreadsheet rows.
2. A simple parser detects numbered question blocks and A–H options. It also recognizes an `Answer Key` section with numbered answer rows.
3. The user reviews and edits every extracted question before saving.
4. Single-choice and multiple-choice questions must have a valid answer selection before bulk save. The importer does not guess missing answer keys.
5. The server validates the complete batch and creates all questions in one database transaction.

PDF.js extracts selectable text; it does not OCR scanned PDF pages. Upload scanned pages as images to run OCR. DOCX embedded image diagrams are not extracted automatically; attach those images to the relevant question after extraction. Complex tables, equations, and multi-column layouts may need manual correction during review.

Image OCR uses the English Tesseract model, which is downloaded by the browser on first use. Image uploads are stored through the existing Cloudinary-backed `/api/uploads` route under the `test-panel` folder. The server must have its existing `CLOUDINARY_*` environment variables configured for image attachments to persist.

## Database change

The additive migration `20261222100000_test_panel_question_media` adds `mediaUrls TEXT[]` to `TestPanelQuestion`. It does not alter the existing `Assessment` model or Student assignment workflow.
