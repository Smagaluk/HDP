"use client";

import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Mail, MapPin, Send, CheckCircle } from 'lucide-react';

export default function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    company: '',
    interest: '',
    message: '',
    website: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState('');
  const submissionId = useRef(null);
  const inFlight = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setIsSubmitting(true);
    setError('');

    const fallback = 'We could not send your message. Please try again or email us directly.';
    try {
      submissionId.current ||= crypto.randomUUID();
      const result = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, submissionId: submissionId.current }),
      });
      const confirmation = await result.json().catch(() => null);
      if (!result.ok || confirmation?.ok !== true) {
        setError(typeof confirmation?.error === 'string' ? confirmation.error : fallback);
        return;
      }
      setIsSubmitted(true);
    } catch {
      setError(fallback);
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const handleChange = (field, value) => {
    submissionId.current = null;
    setError('');
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <div className="pt-20 lg:pt-24">
      {/* Hero */}
      <section className="py-20 lg:py-28 bg-[#F3F2ED]">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-3xl"
          >
            <p className="text-xs font-semibold tracking-widest uppercase text-[#1B2944] mb-6">
              Get in Touch
            </p>
            <h1 className="text-4xl lg:text-5xl font-medium text-[#070707] tracking-tight leading-tight">
              Let's start a conversation.
            </h1>
            <p className="mt-6 text-lg text-[#474E5E] leading-relaxed">
              Whether you're exploring a development opportunity, seeking a capital 
              partner, or interested in learning more about our work, we'd welcome 
              the opportunity to connect.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Contact Form */}
      <section className="py-16 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
            {/* Form */}
            <div className="lg:col-span-2">
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
              >
                {isSubmitted ? (
                  <div className="text-center py-16 px-8 bg-[#F3F2ED]" role="status">
                    <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-6" />
                    <h2 className="text-2xl font-medium text-[#070707] mb-4">
                      Thank you for reaching out.
                    </h2>
                    <p className="text-[#474E5E] max-w-md mx-auto">
                      Your message has been sent. We will respond within 1-2 business days.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit}>
                    <fieldset disabled={isSubmitting} className="space-y-8">
                      <div className="sr-only" aria-hidden="true">
                        <Label htmlFor="website">Leave this field blank</Label>
                        <Input
                          id="website"
                          name="website"
                          tabIndex={-1}
                          autoComplete="off"
                          value={formData.website}
                          onChange={(e) => handleChange('website', e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <Label htmlFor="name" className="text-sm font-medium text-[#070707]">
                            Name *
                          </Label>
                          <Input
                            id="name"
                            name="name"
                            autoComplete="name"
                            maxLength={120}
                            required
                            value={formData.name}
                            onChange={(e) => handleChange('name', e.target.value)}
                            className="mt-2 border-[#474E5E]/30 focus:border-[#1B2944] focus:ring-[#1B2944]"
                            placeholder="Your name"
                          />
                        </div>
                        <div>
                          <Label htmlFor="email" className="text-sm font-medium text-[#070707]">
                            Email *
                          </Label>
                          <Input
                            id="email"
                            name="email"
                            autoComplete="email"
                            maxLength={254}
                            type="email"
                            required
                            value={formData.email}
                            onChange={(e) => handleChange('email', e.target.value)}
                            className="mt-2 border-[#474E5E]/30 focus:border-[#1B2944] focus:ring-[#1B2944]"
                            placeholder="your@email.com"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <Label htmlFor="company" className="text-sm font-medium text-[#070707]">
                            Company / Organization
                          </Label>
                          <Input
                            id="company"
                            name="company"
                            autoComplete="organization"
                            maxLength={150}
                            value={formData.company}
                            onChange={(e) => handleChange('company', e.target.value)}
                            className="mt-2 border-[#474E5E]/30 focus:border-[#1B2944] focus:ring-[#1B2944]"
                            placeholder="Your organization"
                          />
                        </div>
                        <div>
                          <Label htmlFor="interest" className="text-sm font-medium text-[#070707]">
                            Area of Interest
                          </Label>
                          <Select
                            disabled={isSubmitting}
                            value={formData.interest}
                            onValueChange={(value) => handleChange('interest', value)}
                          >
                            <SelectTrigger id="interest" className="mt-2 border-[#474E5E]/30">
                              <SelectValue placeholder="Select an option" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="investment">Investment Partnership</SelectItem>
                              <SelectItem value="development">Development Opportunity</SelectItem>
                              <SelectItem value="municipal">Municipal Partnership</SelectItem>
                              <SelectItem value="general">General Inquiry</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div>
                        <Label htmlFor="message" className="text-sm font-medium text-[#070707]">
                          Message *
                        </Label>
                        <Textarea
                          id="message"
                          name="message"
                          maxLength={5000}
                          required
                          rows={6}
                          value={formData.message}
                          onChange={(e) => handleChange('message', e.target.value)}
                          className="mt-2 border-[#474E5E]/30 focus:border-[#1B2944] focus:ring-[#1B2944] resize-none"
                          placeholder="Tell us about your inquiry..."
                        />
                      </div>

                      {error && (
                        <div role="alert" className="border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                          <p>{error}</p>
                          <a href="mailto:info@hrtgdev.com" className="mt-2 inline-block font-medium underline">
                            Email info@hrtgdev.com directly
                          </a>
                        </div>
                      )}

                      <Button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full md:w-auto px-8 py-4 bg-[#1B2944] hover:bg-[#070707] text-white font-medium h-auto"
                      >
                        {isSubmitting ? (
                          'Sending...'
                        ) : (
                          <>
                            Send Message
                            <Send className="ml-2 w-4 h-4" />
                          </>
                        )}
                      </Button>
                    </fieldset>
                  </form>
                )}
              </motion.div>
            </div>

            {/* Contact Info */}
            <div className="lg:col-span-1">
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.3 }}
              >
                <div className="bg-[#F3F2ED] p-8">
                  <h3 className="text-sm font-semibold tracking-widest uppercase text-[#474E5E] mb-8">
                    Contact Information
                  </h3>

                  <div className="space-y-8">
                    <div className="flex items-start gap-4">
                      <Mail className="w-5 h-5 text-[#1B2944] flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-[#474E5E] uppercase tracking-wide mb-1">Email</p>
                        <a 
                          href="mailto:info@hrtgdev.com"
                          className="text-[#070707] hover:text-[#1B2944] transition-colors"
                        >
                          info@hrtgdev.com
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <MapPin className="w-5 h-5 text-[#1B2944] flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs text-[#474E5E] uppercase tracking-wide mb-1">Location</p>
                        <p className="text-[#070707]">151 S Old Woodward</p>
                        <p className="text-[#070707]">Birmingham, MI</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-12 pt-8 border-t border-[#474E5E]/20">
                    <p className="text-sm text-[#474E5E] leading-relaxed">
                      We typically respond to inquiries within 1-2 business days. 
                      For urgent matters, please indicate so in your message.
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}