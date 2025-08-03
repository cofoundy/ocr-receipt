import { TextractReceiptProcessor } from './textractClient.js';
import { ReceiptParser } from './receiptParser.js';
import dotenv from 'dotenv';
import fs from 'fs/promises';
import path from 'path';

// Load environment variables
dotenv.config();

/**
 * Main function to process receipts
 */
async function processReceipt(imagePath, options = {}) {
    const { useExpenseAPI = true, uploadToS3 = false, outputPath } = options;
    
    console.log(`\nProcessing receipt: ${imagePath}`);
    console.log(`Using ${useExpenseAPI ? 'AnalyzeExpense' : 'AnalyzeDocument'} API\n`);

    try {
        // Initialize processor and parser
        const processor = new TextractReceiptProcessor();
        const parser = new ReceiptParser();

        let response;
        
        if (uploadToS3 && process.env.S3_BUCKET_NAME) {
            // Upload to S3 and process
            const fileName = path.basename(imagePath);
            const s3Key = `receipts/${Date.now()}-${fileName}`;
            response = await processor.uploadAndProcess(imagePath, s3Key);
        } else {
            // Process directly from file
            response = await processor.processReceiptFromFile(imagePath, useExpenseAPI);
        }

        // Parse the response
        let parsedData;
        let formattedText;
        
        if (useExpenseAPI) {
            parsedData = parser.parseExpenseResponse(response);
            formattedText = parser.formatReceiptAsText(parsedData);
        } else {
            parsedData = parser.parseDocumentResponse(response);
            formattedText = formatDocumentData(parsedData);
        }

        // Display results
        console.log(formattedText);

        // Save results if output path provided
        if (outputPath) {
            const outputData = {
                processedAt: new Date().toISOString(),
                imagePath,
                apiUsed: useExpenseAPI ? 'AnalyzeExpense' : 'AnalyzeDocument',
                parsedData,
                formattedText
            };
            
            await fs.writeFile(outputPath, JSON.stringify(outputData, null, 2));
            console.log(`\nResults saved to: ${outputPath}`);
        }

        return parsedData;

    } catch (error) {
        console.error('Error processing receipt:', error);
        if (error.name === 'CredentialsProviderError') {
            console.error('\nAWS credentials not found. Please set up your credentials:');
            console.error('1. Copy .env.example to .env');
            console.error('2. Add your AWS credentials to .env');
            console.error('3. Make sure you have the necessary AWS permissions for Textract');
        }
        throw error;
    }
}

/**
 * Format document data (from AnalyzeDocument API)
 */
function formatDocumentData(data) {
    let text = '=== DOCUMENT ANALYSIS ===\n\n';
    
    // Forms data
    if (Object.keys(data.forms).length > 0) {
        text += '=== FORMS (Key-Value Pairs) ===\n';
        Object.entries(data.forms).forEach(([key, value]) => {
            text += `${key}: ${value}\n`;
        });
    }

    // Tables
    if (data.tables.length > 0) {
        text += '\n=== TABLES ===\n';
        data.tables.forEach((table, index) => {
            text += `\nTable ${index + 1}:\n`;
            table.forEach(row => {
                text += row.join(' | ') + '\n';
            });
        });
    }

    // Raw text
    if (data.rawText.length > 0) {
        text += '\n=== RAW TEXT ===\n';
        text += data.rawText.join('\n');
    }

    return text;
}

/**
 * Process multiple receipts from a directory
 */
async function processDirectory(dirPath, options = {}) {
    try {
        const files = await fs.readdir(dirPath);
        const imageFiles = files.filter(file => {
            const ext = path.extname(file).toLowerCase();
            return ['.jpg', '.jpeg', '.png', '.pdf'].includes(ext);
        });

        console.log(`Found ${imageFiles.length} receipt images in ${dirPath}`);

        const results = [];
        for (const file of imageFiles) {
            const filePath = path.join(dirPath, file);
            const outputPath = options.saveResults 
                ? path.join('output', `${path.basename(file, path.extname(file))}_result.json`)
                : null;
            
            try {
                const result = await processReceipt(filePath, { ...options, outputPath });
                results.push({ file, success: true, data: result });
            } catch (error) {
                results.push({ file, success: false, error: error.message });
            }
        }

        return results;
    } catch (error) {
        console.error('Error processing directory:', error);
        throw error;
    }
}

// Example usage
async function main() {
    // Check if AWS credentials are configured
    if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
        console.error('AWS credentials not found in environment variables.');
        console.error('Please copy .env.example to .env and add your credentials.');
        process.exit(1);
    }

    // Example: Process a single receipt
    const receiptPath = process.argv[2];
    
    if (!receiptPath) {
        console.log('Usage: npm start <path-to-receipt-image>');
        console.log('Example: npm start ./receipts/receipt1.jpg');
        console.log('\nOr process all receipts in a directory:');
        console.log('node src/index.js --dir ./receipts');
        process.exit(1);
    }

    if (receiptPath === '--dir' && process.argv[3]) {
        // Process directory
        const dirPath = process.argv[3];
        await processDirectory(dirPath, { 
            useExpenseAPI: true, 
            saveResults: true 
        });
    } else {
        // Process single file
        await processReceipt(receiptPath, {
            useExpenseAPI: true,
            outputPath: './output/receipt_result.json'
        });
    }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
    main().catch(console.error);
}

// Export for use as module
export { processReceipt, processDirectory, TextractReceiptProcessor, ReceiptParser };