#!/bin/bash

# Manual deployment preparation script for AWS Amplify
# This script builds the app and creates a properly structured zip for manual upload

set -e

echo "🚀 Preparing manual deployment for AWS Amplify..."
echo ""

# Step 1: Install dependencies
echo "📦 Installing dependencies..."
npm install

# Step 2: Build the application
echo "🔨 Building application..."
npm run build

# Step 3: Verify build output
echo "✅ Verifying build output..."
if [ ! -f "dist/index.html" ]; then
    echo "❌ Error: dist/index.html not found!"
    exit 1
fi

if [ ! -f "dist/_redirects" ]; then
    echo "⚠️  Warning: dist/_redirects not found. Client-side routing may not work."
fi

echo ""
echo "📊 Build contents:"
ls -lh dist/

# Step 4: Create deployment zip
echo ""
echo "📦 Creating deployment zip..."
cd dist
zip -r ../amplify-manual-deploy.zip . -x "*.DS_Store"
cd ..

# Step 5: Calculate size
FILESIZE=$(du -h amplify-manual-deploy.zip | cut -f1)
echo "✅ Deployment package created: amplify-manual-deploy.zip ($FILESIZE)"

echo ""
echo "🎉 Build complete! Next steps:"
echo ""
echo "Option 1 - Upload via AWS Console:"
echo "  1. Go to https://console.aws.amazon.com/amplify/"
echo "  2. Click 'New app' → 'Deploy without Git provider'"
echo "  3. Upload: amplify-manual-deploy.zip"
echo ""
echo "Option 2 - Drag and drop dist folder:"
echo "  1. Go to https://console.aws.amazon.com/amplify/"
echo "  2. Click 'New app' → 'Deploy without Git provider'"
echo "  3. Drag the entire 'dist' folder (not zipped)"
echo ""
echo "📖 For more deployment options, see DEPLOYMENT.md"
