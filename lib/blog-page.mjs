const images = {
  web: '/images/visual-70ec292dc8a1.webp',
  mobile: '/images/visual-67eb2cf8b832.webp',
  ai: '/images/visual-795e14dda8ac.webp',
  software: '/images/visual-7e581f7678bb.webp',
  uiux: '/images/visual-a8aa37f6ed2c.webp',
  performance: '/images/visual-b3651098710e.webp',
};

const posts = [
  ['Web Development', 'web', 'React Tutorial: Build a Modern Web App Step by Step', 'A practical, beginner-friendly guide to building a real-world React application from setup to deployment.', '2025-01-20', 12],
  ['Mobile Apps', 'mobile', 'App Design Guide: Plan, Design, and Build a Great Mobile App', 'A complete guide to mobile app design, from idea validation and UX flows to a polished, user-friendly interface.', '2025-01-16', 10],
  ['AI & Automation', 'ai', 'AI for Developers: A Practical Guide to Integrating AI into Your Apps', 'Learn how to use modern AI tools and APIs to add real value to your applications, with practical examples and use cases.', '2025-01-12', 14],
  ['Software Development', 'software', 'MVP Guide: How to Build, Launch, and Validate Your Product Faster', 'A step-by-step guide to building a minimum viable product (MVP) that helps you test ideas, gain users, and reduce risk.', '2025-01-09', 11],
  ['UI/UX', 'uiux', 'UI/UX Design Guide: Create User-Centered Digital Experiences', 'A practical guide to UI/UX design, covering key principles, process, and best practices for building intuitive and engaging apps.', '2025-01-06', 13],
  ['Web Development', 'performance', 'Website Performance Guide: How to Make Your Site Faster and More Reliable', 'A hands-on guide to improving website speed and performance, with proven techniques, tools, and a practical optimization checklist.', '2025-01-02', 10],
  ['Web Development', 'web', "A Beginner's Guide to Modern JavaScript", 'Understand modern JavaScript features and the everyday patterns that make your projects cleaner and easier to maintain.', '2024-12-28', 9],
  ['Mobile Apps', 'mobile', 'Flutter vs React Native: Choosing the Right Framework', 'Compare development workflows, platform support, and long-term maintenance for cross-platform mobile applications.', '2024-12-24', 11],
  ['AI & Automation', 'ai', 'How AI Can Streamline Business Workflows', 'Explore practical automation opportunities and ways to incorporate AI into repetitive business processes.', '2024-12-20', 8],
  ['Software Development', 'software', 'From Idea to Product: A Practical Development Roadmap', 'Learn how to prioritize requirements, plan milestones, and move from a product concept to a working release.', '2024-12-16', 12],
  ['UI/UX', 'uiux', 'Designing Better User Onboarding Experiences', 'Discover ways to reduce confusion and help new users understand the value of your digital product.', '2024-12-12', 8],
  ['Web Development', 'performance', 'Web Accessibility: Build for Everyone', 'Learn practical accessibility checks for readable content, keyboard navigation, and inclusive interfaces.', '2024-12-08', 10],
  ['Web Development', 'web', 'Building Reliable REST APIs for Web Applications', 'Understand API endpoints, validation, error handling, and documentation for robust client-server applications.', '2024-12-04', 13],
  ['Mobile Apps', 'mobile', 'Mobile App Navigation Patterns That Work', 'Explore tabs, navigation stacks, and other patterns to make journeys through your app feel more natural.', '2024-11-30', 9],
  ['AI & Automation', 'ai', 'Getting Started with Generative AI in Your Product', 'Learn how to identify useful AI features, evaluate generated outputs, and design responsible user experiences.', '2024-11-26', 12],
  ['Software Development', 'software', 'How to Write Better Software Requirements', 'Turn business needs into clear, actionable requirements that developers and stakeholders can understand.', '2024-11-22', 10],
  ['UI/UX', 'uiux', 'Creating a Design System from Scratch', 'Build a consistent collection of design tokens, components, and rules that scales with your product.', '2024-11-18', 13],
  ['Web Development', 'performance', 'SEO Fundamentals for Developers', 'Explore technical SEO essentials for a website that is easier to discover, navigate, and understand.', '2024-11-14', 10],
  ['Web Development', 'web', 'Getting Started with TypeScript', 'Discover how types, interfaces, and editor tooling can improve the clarity of JavaScript applications.', '2024-11-10', 11],
  ['Mobile Apps', 'mobile', 'A Guide to Testing Your Mobile Application', 'Plan and run useful tests across screen sizes, devices, and real-world usage scenarios.', '2024-11-06', 9],
  ['AI & Automation', 'ai', 'How to Build a Helpful AI Chat Assistant', 'Explore assistant design, response quality, and the basics of integrating helpful chat interactions.', '2024-11-02', 14],
  ['Software Development', 'software', 'Agile Development: A Practical Guide for Small Teams', 'Learn how short iterations, clear priorities, and regular feedback help teams deliver software effectively.', '2024-10-29', 10],
];

function formatDate(value) {
  return new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function card([category, imageKey, title, description, date, minutes], index) {
  return ['article', { class: 'neksoft-blog__card' }, [
    ['img', {
      alt: title,
      class: 'neksoft-blog__image',
      decoding: 'async',
      height: '111',
      loading: index < 6 ? 'eager' : 'lazy',
      src: images[imageKey],
      width: '372',
    }, []],
    ['div', { class: 'neksoft-blog__content' }, [
      ['span', { class: 'neksoft-blog__topic' }, [category]],
      ['h2', { class: 'neksoft-blog__title' }, [title]],
      ['p', { class: 'neksoft-blog__description' }, [description]],
      ['div', { class: 'neksoft-blog__meta' }, [
        ['span', { class: 'neksoft-blog__detail' }, [formatDate(date)]],
        ['span', { class: 'neksoft-blog__detail' }, [minutes + ' min read']],
        ['a', {
          'aria-label': 'Read guide: ' + title,
          class: 'neksoft-blog__read',
          href: '/insights/',
        }, ['Read guide →']],
      ]],
    ]],
  ]];
}

const page = {
  title: 'NekSoft Blog | Practical Engineering Guides',
  description: 'Practical tutorials and in-depth guides on web development, mobile apps, AI, product building, UI/UX, and more.',
  heading: 'Learn something new.',
  image: images.web,
  layout: 'inherit',
  indexable: true,
  sections: [
    {
      id: 's1',
      name: 'The NekSoft Blog',
      variant: 'approved',
      hidden: false,
      node: ['section', { 'aria-labelledby': 'neksoft-hero-title', class: 'neksoft-hero' }, [
        ['img', {
          alt: 'Software engineering workspace',
          class: 'neksoft-hero__image',
          decoding: 'async',
          height: '941',
          loading: 'eager',
          src: images.web,
          width: '1672',
        }, []],
        ['div', { class: 'neksoft-hero__inner' }, [
          ['span', { class: 'neksoft-hero__eyebrow' }, ['The NekSoft Blog']],
          ['h1', { class: 'neksoft-hero__title', id: 'neksoft-hero-title' }, ['Learn something ', ['span', {}, ['new.']]]],
          ['p', { class: 'neksoft-hero__description' }, ['Practical tutorials and in-depth guides on web development, mobile apps, AI, product building, UI/UX, and more.']],
          ['span', { 'aria-hidden': 'true', class: 'neksoft-hero__rule' }, []],
        ]],
      ]],
    },
    {
      id: 's2',
      name: 'All blog posts',
      variant: 'approved',
      hidden: false,
      node: ['section', { 'aria-label': 'All blog posts', class: 'neksoft-blog' }, [
        ['div', { 'aria-live': 'polite', class: 'neksoft-blog__grid', id: 'blogCards' }, posts.map(card)],
        ['nav', { 'aria-label': 'Blog pages', class: 'neksoft-blog__pagination', id: 'blogPagination' }, []],
      ]],
    },
  ],
};

export default page;
