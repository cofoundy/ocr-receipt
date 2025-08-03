# AWS Textract Receipt OCR POC

A proof of concept for extracting text and structured data from receipts using AWS Textract.

## Features

- Extract vendor name, date, total, tax, and line items from receipts
- Support for both AnalyzeExpense API (specialized for receipts) and AnalyzeDocument API
- Process images directly or via S3
- Parse structured data from Textract responses
- Support for JPEG, PNG, and PDF formats

## Prerequisites

- Node.js 16+
- AWS Account with Textract access
- AWS credentials with permissions for:
  - `textract:AnalyzeExpense`
  - `textract:AnalyzeDocument`
  - `s3:PutObject` (optional, for S3 upload)

## Setup

1. Clone the repository and install dependencies:
```bash
npm install
```

2. Copy `.env.example` to `.env` and add your AWS credentials:
```bash
cp .env.example .env
```

3. Edit `.env` with your credentials:
```
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_REGION=us-east-1
S3_BUCKET_NAME=your-bucket-name (optional)
```

## Usage

### Process a single receipt:
```bash
npm start path/to/receipt.jpg
```

### Process all receipts in a directory:
```bash
node src/index.js --dir ./receipts
```

### Use as a module:
```javascript
import { processReceipt } from './src/index.js';

const result = await processReceipt('./receipt.jpg', {
    useExpenseAPI: true,  // Use AnalyzeExpense (recommended for receipts)
    uploadToS3: false,    // Upload to S3 before processing
    outputPath: './output.json'  // Save results to file
});
```

## Output

The processor extracts:
- **Vendor**: Store/merchant name
- **Date**: Transaction date
- **Total**: Total amount
- **Tax**: Tax amount
- **Subtotal**: Pre-tax amount
- **Line Items**: Individual items with descriptions and prices
- **Raw Text**: All detected text

## Cost

AWS Textract pricing:
- AnalyzeExpense: $0.0015 per page (first 1M pages)
- AnalyzeDocument: $0.0015 per page (first 1M pages)
- Free tier: 1,000 pages/month for 3 months

## Example Output

```
=== RECEIPT SUMMARY ===

Vendor: GROCERY STORE
Date: 2024-01-15
Total: $45.67
Subtotal: $42.00
Tax: $3.67

=== LINE ITEMS ===

1. Milk 2%
   Quantity: 1
   Unit Price: $4.99
   Amount: $4.99

2. Bread Whole Wheat
   Quantity: 2
   Unit Price: $3.50
   Amount: $7.00
```

## Project Structure

```
├── src/
│   ├── index.js           # Main entry point
│   ├── textractClient.js  # AWS Textract integration
│   └── receiptParser.js   # Response parsing logic
├── .env.example           # Environment variables template
├── package.json
└── README.md
```

## Limitations

- Maximum file size: 10 MB for synchronous processing
- Supported formats: JPEG, PNG, PDF
- AWS region must support Textract
- Requires internet connection for AWS API calls

## Next Steps

- Add batch processing with async jobs for large files
- Implement receipt categorization
- Add export to CSV/Excel
- Create web interface
- Add receipt validation and error handling
- Integrate with accounting software

Key Features:

  1. Extracts all receipt data: vendor, date, total, tax, line
  items
  2. Two processing modes:
    - Direct file processing
    - S3 upload and processing
  3. Flexible output: JSON and formatted text
  4. Batch processing: Process entire directories

  To use it:

  1. Run npm install
  2. Copy .env.example to .env and add your AWS credentials
  3. Process a receipt: npm start path/to/receipt.jpg

  The solution uses AWS Textract's AnalyzeExpense API which is
  specifically designed for receipts and provides structured
  data extraction at $0.0015 per page.