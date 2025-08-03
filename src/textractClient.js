import { TextractClient, AnalyzeExpenseCommand, AnalyzeDocumentCommand } from "@aws-sdk/client-textract";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from 'fs/promises';
import path from 'path';

export class TextractReceiptProcessor {
    constructor(config = {}) {
        this.textractClient = new TextractClient({
            region: config.region || process.env.AWS_REGION || 'us-east-1',
            credentials: config.credentials || {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
            }
        });

        this.s3Client = new S3Client({
            region: config.region || process.env.AWS_REGION || 'us-east-1',
            credentials: config.credentials || {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
            }
        });

        this.bucketName = config.bucketName || process.env.S3_BUCKET_NAME;
    }

    /**
     * Process a receipt image file
     * @param {string} filePath - Path to the receipt image
     * @param {boolean} useExpenseAPI - Use AnalyzeExpense (true) or AnalyzeDocument (false)
     * @returns {Promise<Object>} Extracted receipt data
     */
    async processReceiptFromFile(filePath, useExpenseAPI = true) {
        try {
            // Read the file
            const imageBytes = await fs.readFile(filePath);
            
            // Process based on API choice
            if (useExpenseAPI) {
                return await this.analyzeExpense(imageBytes);
            } else {
                return await this.analyzeDocument(imageBytes);
            }
        } catch (error) {
            console.error('Error processing receipt:', error);
            throw error;
        }
    }

    /**
     * Process receipt from S3
     * @param {string} s3Key - S3 object key
     * @param {boolean} useExpenseAPI - Use AnalyzeExpense (true) or AnalyzeDocument (false)
     * @returns {Promise<Object>} Extracted receipt data
     */
    async processReceiptFromS3(s3Key, useExpenseAPI = true) {
        try {
            const params = {
                Document: {
                    S3Object: {
                        Bucket: this.bucketName,
                        Name: s3Key
                    }
                }
            };

            if (useExpenseAPI) {
                const command = new AnalyzeExpenseCommand(params);
                return await this.textractClient.send(command);
            } else {
                const command = new AnalyzeDocumentCommand({
                    ...params,
                    FeatureTypes: ['FORMS', 'TABLES']
                });
                return await this.textractClient.send(command);
            }
        } catch (error) {
            console.error('Error processing receipt from S3:', error);
            throw error;
        }
    }

    /**
     * Upload file to S3 and process
     * @param {string} filePath - Local file path
     * @param {string} s3Key - S3 key to use
     * @returns {Promise<Object>} Extracted receipt data
     */
    async uploadAndProcess(filePath, s3Key) {
        try {
            // Read file
            const fileContent = await fs.readFile(filePath);
            
            // Upload to S3
            const uploadParams = {
                Bucket: this.bucketName,
                Key: s3Key,
                Body: fileContent,
                ContentType: this.getContentType(filePath)
            };

            await this.s3Client.send(new PutObjectCommand(uploadParams));
            console.log(`File uploaded to S3: ${s3Key}`);

            // Process from S3
            return await this.processReceiptFromS3(s3Key, true);
        } catch (error) {
            console.error('Error uploading and processing:', error);
            throw error;
        }
    }

    /**
     * Analyze expense using AWS Textract AnalyzeExpense API
     * @param {Buffer} imageBytes - Image buffer
     * @returns {Promise<Object>} Raw Textract response
     */
    async analyzeExpense(imageBytes) {
        const params = {
            Document: {
                Bytes: imageBytes
            }
        };

        const command = new AnalyzeExpenseCommand(params);
        return await this.textractClient.send(command);
    }

    /**
     * Analyze document using AWS Textract AnalyzeDocument API
     * @param {Buffer} imageBytes - Image buffer
     * @returns {Promise<Object>} Raw Textract response
     */
    async analyzeDocument(imageBytes) {
        const params = {
            Document: {
                Bytes: imageBytes
            },
            FeatureTypes: ['FORMS', 'TABLES']
        };

        const command = new AnalyzeDocumentCommand(params);
        return await this.textractClient.send(command);
    }

    /**
     * Get content type based on file extension
     * @param {string} filePath - File path
     * @returns {string} Content type
     */
    getContentType(filePath) {
        const ext = path.extname(filePath).toLowerCase();
        const contentTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.pdf': 'application/pdf'
        };
        return contentTypes[ext] || 'application/octet-stream';
    }
}