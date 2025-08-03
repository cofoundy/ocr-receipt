/**
 * Parse and extract structured data from Textract response
 */
export class ReceiptParser {
    /**
     * Parse AnalyzeExpense response into structured receipt data
     * @param {Object} textractResponse - Raw response from Textract AnalyzeExpense
     * @returns {Object} Structured receipt data
     */
    parseExpenseResponse(textractResponse) {
        const receipt = {
            vendor: null,
            date: null,
            total: null,
            subtotal: null,
            tax: null,
            items: [],
            summaryFields: {},
            rawText: []
        };

        if (!textractResponse.ExpenseDocuments || textractResponse.ExpenseDocuments.length === 0) {
            return receipt;
        }

        const expenseDoc = textractResponse.ExpenseDocuments[0];

        // Parse summary fields
        if (expenseDoc.SummaryFields) {
            expenseDoc.SummaryFields.forEach(field => {
                const type = field.Type?.Text;
                const value = field.ValueDetection?.Text;
                
                if (type && value) {
                    receipt.summaryFields[type] = value;
                    
                    // Map common fields
                    switch (type.toUpperCase()) {
                        case 'VENDOR':
                        case 'VENDOR_NAME':
                        case 'NAME':
                            receipt.vendor = value;
                            break;
                        case 'INVOICE_RECEIPT_DATE':
                        case 'DATE':
                            receipt.date = value;
                            break;
                        case 'TOTAL':
                        case 'AMOUNT_DUE':
                            receipt.total = this.parseAmount(value);
                            break;
                        case 'SUBTOTAL':
                            receipt.subtotal = this.parseAmount(value);
                            break;
                        case 'TAX':
                        case 'TAX_AMOUNT':
                            receipt.tax = this.parseAmount(value);
                            break;
                    }
                }
            });
        }

        // Parse line items
        if (expenseDoc.LineItemGroups) {
            expenseDoc.LineItemGroups.forEach(group => {
                if (group.LineItems) {
                    group.LineItems.forEach(lineItem => {
                        const item = this.parseLineItem(lineItem);
                        if (item) {
                            receipt.items.push(item);
                        }
                    });
                }
            });
        }

        // Extract all text
        if (expenseDoc.Blocks) {
            expenseDoc.Blocks.forEach(block => {
                if (block.BlockType === 'LINE' && block.Text) {
                    receipt.rawText.push(block.Text);
                }
            });
        }

        return receipt;
    }

    /**
     * Parse AnalyzeDocument response (forms and tables)
     * @param {Object} textractResponse - Raw response from Textract AnalyzeDocument
     * @returns {Object} Structured data
     */
    parseDocumentResponse(textractResponse) {
        const result = {
            forms: {},
            tables: [],
            rawText: []
        };

        if (!textractResponse.Blocks) {
            return result;
        }

        const blocks = textractResponse.Blocks;
        const blockMap = {};

        // Create block map for easy lookup
        blocks.forEach(block => {
            blockMap[block.Id] = block;
        });

        blocks.forEach(block => {
            // Extract raw text
            if (block.BlockType === 'LINE') {
                result.rawText.push(block.Text || '');
            }

            // Extract key-value pairs (forms)
            if (block.BlockType === 'KEY_VALUE_SET' && block.EntityTypes?.includes('KEY')) {
                const key = this.getTextFromBlock(block, blockMap);
                const value = this.getValueForKey(block, blocks, blockMap);
                if (key) {
                    result.forms[key] = value;
                }
            }

            // Extract tables
            if (block.BlockType === 'TABLE') {
                const table = this.parseTable(block, blockMap);
                if (table.length > 0) {
                    result.tables.push(table);
                }
            }
        });

        return result;
    }

    /**
     * Parse a line item from expense response
     * @param {Object} lineItem - Line item from Textract
     * @returns {Object|null} Parsed line item
     */
    parseLineItem(lineItem) {
        if (!lineItem.LineItemExpenseFields) {
            return null;
        }

        const item = {
            description: null,
            quantity: null,
            unitPrice: null,
            amount: null,
            fields: {}
        };

        lineItem.LineItemExpenseFields.forEach(field => {
            const type = field.Type?.Text;
            const value = field.ValueDetection?.Text;

            if (type && value) {
                item.fields[type] = value;

                switch (type.toUpperCase()) {
                    case 'ITEM':
                    case 'DESCRIPTION':
                    case 'PRODUCT_NAME':
                        item.description = value;
                        break;
                    case 'QUANTITY':
                        item.quantity = parseFloat(value) || 1;
                        break;
                    case 'UNIT_PRICE':
                    case 'PRICE':
                        item.unitPrice = this.parseAmount(value);
                        break;
                    case 'EXPENSE':
                    case 'AMOUNT':
                    case 'LINE_TOTAL':
                        item.amount = this.parseAmount(value);
                        break;
                }
            }
        });

        return item.description || item.amount ? item : null;
    }

    /**
     * Parse amount string to number
     * @param {string} amountStr - Amount string (e.g., "$10.99", "10.99")
     * @returns {number|null} Parsed amount
     */
    parseAmount(amountStr) {
        if (!amountStr) return null;
        
        // Remove currency symbols and commas
        const cleaned = amountStr.replace(/[$,]/g, '').trim();
        const amount = parseFloat(cleaned);
        
        return isNaN(amount) ? null : amount;
    }

    /**
     * Get text from a block and its relationships
     * @param {Object} block - Textract block
     * @param {Object} blockMap - Map of block IDs to blocks
     * @returns {string} Extracted text
     */
    getTextFromBlock(block, blockMap) {
        let text = '';
        
        if (block.Relationships) {
            block.Relationships.forEach(relationship => {
                if (relationship.Type === 'CHILD') {
                    relationship.Ids.forEach(id => {
                        const childBlock = blockMap[id];
                        if (childBlock && childBlock.BlockType === 'WORD') {
                            text += childBlock.Text + ' ';
                        }
                    });
                }
            });
        }
        
        return text.trim();
    }

    /**
     * Get value for a key block
     * @param {Object} keyBlock - Key block
     * @param {Array} blocks - All blocks
     * @param {Object} blockMap - Block map
     * @returns {string} Value text
     */
    getValueForKey(keyBlock, blocks, blockMap) {
        let valueText = '';
        
        if (keyBlock.Relationships) {
            keyBlock.Relationships.forEach(relationship => {
                if (relationship.Type === 'VALUE') {
                    relationship.Ids.forEach(id => {
                        const valueBlock = blockMap[id];
                        if (valueBlock) {
                            valueText = this.getTextFromBlock(valueBlock, blockMap);
                        }
                    });
                }
            });
        }
        
        return valueText;
    }

    /**
     * Parse a table block
     * @param {Object} tableBlock - Table block
     * @param {Object} blockMap - Block map
     * @returns {Array} 2D array representing the table
     */
    parseTable(tableBlock, blockMap) {
        const table = [];
        const cells = {};
        let maxRow = 0;
        let maxCol = 0;

        if (tableBlock.Relationships) {
            tableBlock.Relationships.forEach(relationship => {
                if (relationship.Type === 'CHILD') {
                    relationship.Ids.forEach(id => {
                        const cell = blockMap[id];
                        if (cell && cell.BlockType === 'CELL') {
                            const row = cell.RowIndex - 1;
                            const col = cell.ColumnIndex - 1;
                            maxRow = Math.max(maxRow, row);
                            maxCol = Math.max(maxCol, col);
                            
                            const text = this.getTextFromBlock(cell, blockMap);
                            if (!cells[row]) cells[row] = {};
                            cells[row][col] = text;
                        }
                    });
                }
            });
        }

        // Convert to 2D array
        for (let r = 0; r <= maxRow; r++) {
            const row = [];
            for (let c = 0; c <= maxCol; c++) {
                row.push(cells[r]?.[c] || '');
            }
            table.push(row);
        }

        return table;
    }

    /**
     * Format receipt data as readable text
     * @param {Object} receipt - Parsed receipt data
     * @returns {string} Formatted text
     */
    formatReceiptAsText(receipt) {
        let text = '=== RECEIPT SUMMARY ===\n\n';
        
        if (receipt.vendor) {
            text += `Vendor: ${receipt.vendor}\n`;
        }
        if (receipt.date) {
            text += `Date: ${receipt.date}\n`;
        }
        if (receipt.total !== null) {
            text += `Total: $${receipt.total.toFixed(2)}\n`;
        }
        if (receipt.subtotal !== null) {
            text += `Subtotal: $${receipt.subtotal.toFixed(2)}\n`;
        }
        if (receipt.tax !== null) {
            text += `Tax: $${receipt.tax.toFixed(2)}\n`;
        }

        if (receipt.items.length > 0) {
            text += '\n=== LINE ITEMS ===\n';
            receipt.items.forEach((item, index) => {
                text += `\n${index + 1}. ${item.description || 'Item'}\n`;
                if (item.quantity) {
                    text += `   Quantity: ${item.quantity}\n`;
                }
                if (item.unitPrice !== null) {
                    text += `   Unit Price: $${item.unitPrice.toFixed(2)}\n`;
                }
                if (item.amount !== null) {
                    text += `   Amount: $${item.amount.toFixed(2)}\n`;
                }
            });
        }

        if (Object.keys(receipt.summaryFields).length > 0) {
            text += '\n=== ALL FIELDS ===\n';
            Object.entries(receipt.summaryFields).forEach(([key, value]) => {
                text += `${key}: ${value}\n`;
            });
        }

        return text;
    }
}