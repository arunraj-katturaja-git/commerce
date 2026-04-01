import { Router } from 'express';
import { getOtpLength } from '../services/auth.js';

const router = Router();

type OpenApiDocument = Record<string, unknown>;

function buildOpenApiSpec(baseUrl: string): OpenApiDocument {
  const otpExample = '1'.repeat(getOtpLength());

  return {
    openapi: '3.1.0',
    info: {
      title: 'Mill Commerce API',
      version: '1.0.0',
      description: 'Node commerce API for storefront, cart, orders, payments, users, and CMS-backed content.',
    },
    servers: [
      {
        url: baseUrl,
        description: 'Current server',
      },
    ],
    tags: [
      { name: 'Health', description: 'Service health checks' },
      { name: 'Products', description: 'Catalog product endpoints' },
      { name: 'Cart', description: 'Cart operations' },
      { name: 'Orders', description: 'Order operations' },
      { name: 'Payment', description: 'Payment operations' },
      { name: 'Users', description: 'User operations' },
      { name: 'CMS', description: 'CMS content proxied from Strapi' },
    ],
    paths: {
      '/api/health': {
        get: {
          tags: ['Health'],
          summary: 'Health check',
          responses: {
            '200': {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', example: 'ok' },
                      service: { type: 'string', example: 'commerce' },
                    },
                    required: ['status', 'service'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/products': {
        get: {
          tags: ['Products'],
          summary: 'List products',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, default: 24 },
            },
            {
              name: 'featured',
              in: 'query',
              schema: { type: 'boolean', default: false },
            },
          ],
          responses: {
            '200': {
              description: 'Product list',
              content: {
                'application/json': {
                  schema: {
                    $ref: '#/components/schemas/ProductListResponse',
                  },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
        post: {
          tags: ['Products'],
          summary: 'Create product',
          description: 'Not implemented in commerce API. Product creation is managed in Strapi.',
          responses: {
            '501': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/products/{identifier}': {
        get: {
          tags: ['Products'],
          summary: 'Get product by id or slug',
          parameters: [
            {
              name: 'identifier',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Product found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ProductResponse' },
                },
              },
            },
            '404': {
              $ref: '#/components/responses/ErrorResponse',
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cart/{userId}': {
        get: {
          tags: ['Cart'],
          summary: 'Get cart by user id',
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Cart payload placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/cart/{userId}/add': {
        post: {
          tags: ['Cart'],
          summary: 'Add item to cart',
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: true,
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Cart add placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/cart/{userId}/remove/{itemId}': {
        delete: {
          tags: ['Cart'],
          summary: 'Remove item from cart',
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'itemId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Cart remove placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/orders': {
        post: {
          tags: ['Orders'],
          summary: 'Create order',
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: true,
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Order created placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/orders/{userId}': {
        get: {
          tags: ['Orders'],
          summary: 'Get orders by user id',
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Orders placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/orders/{orderId}/status': {
        get: {
          tags: ['Orders'],
          summary: 'Get order status',
          parameters: [
            {
              name: 'orderId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Order status placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/payment/process': {
        post: {
          tags: ['Payment'],
          summary: 'Process payment',
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: true,
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Payment process placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/payment/status/{transactionId}': {
        get: {
          tags: ['Payment'],
          summary: 'Get payment status',
          parameters: [
            {
              name: 'transactionId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Payment status placeholder response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/MessageResponse' },
                },
              },
            },
          },
        },
      },
      '/api/users/guest-session': {
        post: {
          tags: ['Users'],
          summary: 'Create guest session',
          responses: {
            '201': {
              description: 'Guest session created',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/GuestSessionResponse' },
                },
              },
            },
          },
        },
      },
      '/api/users/request-otp': {
        post: {
          tags: ['Users'],
          summary: 'Request mobile OTP',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RequestOtpBody' },
              },
            },
          },
          responses: {
            '200': {
              description: 'OTP requested',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/RequestOtpResponse' },
                },
              },
            },
            '400': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/users/verify-otp': {
        post: {
          tags: ['Users'],
          summary: 'Verify OTP and create authenticated session',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/VerifyOtpBody' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Authenticated session created',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AuthSessionResponse' },
                },
              },
            },
            '400': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/users/session': {
        get: {
          tags: ['Users'],
          summary: 'Get current authenticated session',
          parameters: [
            {
              name: 'Authorization',
              in: 'header',
              required: true,
              schema: { type: 'string', example: 'Bearer session_token_here' },
            },
          ],
          responses: {
            '200': {
              description: 'Current session payload',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AuthSessionResponse' },
                },
              },
            },
            '401': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/users/logout': {
        post: {
          tags: ['Users'],
          summary: 'Logout current session',
          parameters: [
            {
              name: 'Authorization',
              in: 'header',
              required: true,
              schema: { type: 'string', example: 'Bearer session_token_here' },
            },
          ],
          responses: {
            '200': {
              description: 'Logout response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/LogoutResponse' },
                },
              },
            },
            '401': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cms/site-settings': {
        get: {
          tags: ['CMS'],
          summary: 'Get site settings from Strapi',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Site settings',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CmsSettingsResponse' },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cms/settings': {
        get: {
          tags: ['CMS'],
          summary: 'Backward-compatible alias for site settings',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Site settings alias response',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CmsSettingsResponse' },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cms/home-page': {
        get: {
          tags: ['CMS'],
          summary: 'Get homepage content from Strapi',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Homepage content',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CmsHomePageResponse' },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cms/banners': {
        get: {
          tags: ['CMS'],
          summary: 'Get active banners from Strapi',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Banner list',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CmsBannerListResponse' },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
      '/api/cms/faqs': {
        get: {
          tags: ['CMS'],
          summary: 'Get active FAQs from Strapi',
          parameters: [
            {
              name: 'locale',
              in: 'query',
              schema: { type: 'string', enum: ['en', 'ta'], default: 'en' },
            },
            {
              name: 'topic',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['product', 'shipping', 'orders', 'payment', 'general'],
              },
            },
          ],
          responses: {
            '200': {
              description: 'FAQ list',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CmsFaqListResponse' },
                },
              },
            },
            '500': {
              $ref: '#/components/responses/ErrorResponse',
            },
          },
        },
      },
    },
    components: {
      responses: {
        ErrorResponse: {
          description: 'Error response',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', example: false },
                  error: { type: 'string', example: 'Failed to fetch products' },
                },
                required: ['success', 'error'],
              },
            },
          },
        },
      },
      schemas: {
        MessageResponse: {
          type: 'object',
          properties: {
            message: { type: 'string' },
          },
          required: ['message'],
        },
        UserProfile: {
          type: 'object',
          properties: {
            id: { type: 'string', example: '0f1c2d3e-4a5b-6789-0123-456789abcdef' },
            mobile: { type: 'string', example: '+919876543210' },
            name: { type: 'string', nullable: true, example: 'Arun Raj' },
            isActive: { type: 'boolean', example: true },
            lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
          },
          required: ['id', 'mobile', 'isActive'],
        },
        GuestSession: {
          type: 'object',
          properties: {
            token: { type: 'string', example: 'guest_token_here' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
          required: ['token', 'expiresAt'],
        },
        GuestSessionResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/GuestSession' },
          },
          required: ['success', 'data'],
        },
        RequestOtpBody: {
          type: 'object',
          properties: {
            mobile: { type: 'string', example: '9876543210' },
          },
          required: ['mobile'],
        },
        RequestOtpPayload: {
          type: 'object',
          properties: {
            mobile: { type: 'string', example: '+919876543210' },
            expiresAt: { type: 'string', format: 'date-time' },
            otpLength: { type: 'integer', example: getOtpLength() },
            code: {
              type: 'string',
              nullable: true,
              example: otpExample,
              description: 'Returned only in non-production environments for mock OTP flow.',
            },
          },
          required: ['mobile', 'expiresAt', 'otpLength'],
        },
        RequestOtpResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/RequestOtpPayload' },
          },
          required: ['success', 'data'],
        },
        VerifyOtpBody: {
          type: 'object',
          properties: {
            mobile: { type: 'string', example: '9876543210' },
            code: { type: 'string', example: otpExample },
            guestToken: { type: 'string', nullable: true, example: 'guest_token_here' },
          },
          required: ['mobile', 'code'],
        },
        AuthSession: {
          type: 'object',
          properties: {
            sessionToken: { type: 'string', example: 'session_token_here' },
            expiresAt: { type: 'string', format: 'date-time' },
            user: { $ref: '#/components/schemas/UserProfile' },
          },
          required: ['sessionToken', 'expiresAt', 'user'],
        },
        AuthSessionResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/AuthSession' },
          },
          required: ['success', 'data'],
        },
        LogoutResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'object',
              properties: {
                loggedOut: { type: 'boolean', example: true },
              },
              required: ['loggedOut'],
            },
          },
          required: ['success', 'data'],
        },
        ProductVariant: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'variant-1' },
            label: { type: 'string', example: '1 L' },
            price: { type: 'number', example: 460 },
            compareAtPrice: { type: 'number', nullable: true, example: 500 },
            stockQuantity: { type: 'number', example: 28 },
          },
          required: ['id', 'label', 'price', 'stockQuantity'],
        },
        Product: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'product-1' },
            slug: { type: 'string', example: 'groundnut-oil' },
            name: { type: 'string', example: 'Groundnut Oil' },
            description: { type: 'string', example: 'Aromatic groundnut oil suitable for everyday cooking.' },
            longDescription: {
              type: 'string',
              nullable: true,
              example: '<p>Rich in nutrients and antioxidants, our groundnut oil is ideal for everyday cooking.</p>',
            },
            imageUrl: { type: 'string', nullable: true, example: 'http://localhost:1337/uploads/groundnut.jpg' },
            inStock: { type: 'boolean', example: true },
            startingPrice: { type: 'number', example: 240 },
            variants: {
              type: 'array',
              items: { $ref: '#/components/schemas/ProductVariant' },
            },
          },
          required: ['id', 'slug', 'name', 'description', 'inStock', 'startingPrice', 'variants'],
        },
        ProductListResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'array',
              items: { $ref: '#/components/schemas/Product' },
            },
            meta: {
              type: 'object',
              properties: {
                locale: { type: 'string', example: 'en' },
                count: { type: 'number', example: 6 },
                featured: { type: 'boolean', example: true },
              },
            },
          },
          required: ['success', 'data'],
        },
        ProductResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/Product' },
          },
          required: ['success', 'data'],
        },
        CmsSettings: {
          type: 'object',
          properties: {
            siteName: { type: 'string', nullable: true },
            tagline: { type: 'string', nullable: true },
            supportPhone: { type: 'string', nullable: true },
            mobile: { type: 'string', nullable: true },
            addressLines: {
              type: 'array',
              items: { type: 'string' },
            },
            footerNote: { type: 'string', nullable: true },
            logoUrl: { type: 'string', nullable: true },
          },
        },
        CmsSettingsResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/CmsSettings' },
            meta: {
              type: 'object',
              properties: {
                locale: { type: 'string', example: 'en' },
              },
            },
          },
          required: ['success', 'data'],
        },
        CmsHomePage: {
          type: 'object',
          properties: {
            home: {
              type: 'object',
              properties: {
                eyebrow: { type: 'string', nullable: true },
                title: { type: 'string', nullable: true },
                subtitle: { type: 'string', nullable: true },
                primaryCta: { type: 'string', nullable: true },
                secondaryCta: { type: 'string', nullable: true },
                featuredTitle: { type: 'string', nullable: true },
                featuredSubtitle: { type: 'string', nullable: true },
                supportTitle: { type: 'string', nullable: true },
                supportBody: { type: 'string', nullable: true },
              },
            },
            qualityPoints: {
              type: 'array',
              items: { type: 'string' },
            },
            storyboardTitle: { type: 'string', nullable: true },
            storyboardSubtitle: { type: 'string', nullable: true },
            heroBannerImageUrl: { type: 'string', nullable: true },
            featuredBackgroundImageUrl: { type: 'string', nullable: true },
            supportBackgroundImageUrl: { type: 'string', nullable: true },
          },
        },
        CmsHomePageResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { $ref: '#/components/schemas/CmsHomePage' },
            meta: {
              type: 'object',
              properties: {
                locale: { type: 'string', example: 'en' },
              },
            },
          },
          required: ['success', 'data'],
        },
        CmsBanner: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'banner-1' },
            title: { type: 'string', example: 'Premium Oils' },
            subtitle: { type: 'string', nullable: true },
            ctaText: { type: 'string', nullable: true },
            ctaLink: { type: 'string', nullable: true },
            imageUrl: { type: 'string', nullable: true },
            sortOrder: { type: 'number', example: 1 },
          },
          required: ['id', 'title', 'sortOrder'],
        },
        CmsBannerListResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'array',
              items: { $ref: '#/components/schemas/CmsBanner' },
            },
            meta: {
              type: 'object',
              properties: {
                locale: { type: 'string', example: 'en' },
                count: { type: 'number', example: 1 },
              },
            },
          },
          required: ['success', 'data'],
        },
        CmsFaq: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'faq-1' },
            question: { type: 'string', example: 'What pack sizes are available?' },
            answer: { type: 'string', example: '<p>We offer 500 ml and 1 L packs.</p>' },
            topic: { type: 'string', example: 'product' },
            sortOrder: { type: 'number', example: 1 },
          },
          required: ['id', 'question', 'answer', 'topic', 'sortOrder'],
        },
        CmsFaqListResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'array',
              items: { $ref: '#/components/schemas/CmsFaq' },
            },
            meta: {
              type: 'object',
              properties: {
                locale: { type: 'string', example: 'en' },
                topic: { type: 'string', nullable: true, example: 'product' },
                count: { type: 'number', example: 4 },
              },
            },
          },
          required: ['success', 'data'],
        },
      },
    },
  };
}

function buildSwaggerHtml(openApiUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Mill Commerce API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #f6f7f9; }
      .topbar { display: none; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: ${JSON.stringify(openApiUrl)},
        dom_id: '#swagger-ui',
        deepLinking: true,
        displayRequestDuration: true,
        persistAuthorization: true,
      });
    </script>
  </body>
</html>`;
}

router.get('/openapi.json', (req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.json(buildOpenApiSpec(baseUrl));
});

router.get('/', (req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.type('html').send(buildSwaggerHtml(`${baseUrl}/api/docs/openapi.json`));
});

export default router;
