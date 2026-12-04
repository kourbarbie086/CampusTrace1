import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { CATEGORIES, CAMPUS_LOCATIONS, HOSTEL_LOCATIONS, HOSTELS } from '../data/mockDatabase';
import { itemsApi } from '../utils/api';
import { fileToBase64 } from '../utils/helpers';
import './ItemModal.css';

const ItemModal = ({ isOpen, onClose, module, onItemAdded, editItem = null, lockedHostel = '' }) => {
  const isEditing = Boolean(editItem);
  const effectiveModule = editItem?.module || module;

  const [type, setType] = useState(editItem?.type || 'found');
  const [title, setTitle] = useState(editItem?.title || '');
  const [description, setDescription] = useState(editItem?.description || '');
  const [category, setCategory] = useState(editItem?.category || '');
  const [location, setLocation] = useState(editItem?.location || '');
  const [hostel, setHostel] = useState(editItem?.hostel || lockedHostel || '');
  const [date, setDate] = useState(editItem?.date || new Date().toISOString().split('T')[0]);
  const [image, setImage] = useState(editItem?.image || null);
  const [imagePreview, setImagePreview] = useState(editItem?.image || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setType(editItem?.type || 'found');
    setTitle(editItem?.title || '');
    setDescription(editItem?.description || '');
    setCategory(editItem?.category || '');
    setLocation(editItem?.location || '');
    setHostel(editItem?.hostel || lockedHostel || '');
    setDate(editItem?.date || new Date().toISOString().split('T')[0]);
    setImage(editItem?.image || null);
    setImagePreview(editItem?.image || null);
    setError('');
  }, [isOpen, editItem, lockedHostel]);

  const locations = effectiveModule === 'hostel' ? HOSTEL_LOCATIONS : CAMPUS_LOCATIONS;
  const hostelsForModule = HOSTELS.filter((h) => !h.includes('Day Scholar'));

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('Image must be smaller than 5MB');
        return;
      }
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
      if (!allowedTypes.includes(file.type)) {
        setError('Only JPEG, PNG, WEBP, or GIF images are allowed.');
        return;
      }
      const base64 = await fileToBase64(file);
      setImage(base64);
      setImagePreview(base64);
    }
  };

  const resetForm = () => {
    setType('found');
    setTitle('');
    setDescription('');
    setCategory('');
    setLocation('');
    setHostel('');
    setDate(new Date().toISOString().split('T')[0]);
    setImage(null);
    setImagePreview(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!title.trim() || !description.trim() || !category || !location || !date) {
      setError('Please fill in all required fields.');
      return;
    }

    if (effectiveModule === 'hostel' && !hostel) {
      setError('Please select a hostel.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        type,
        module: effectiveModule,
        title: title.trim(),
        description: description.trim(),
        category,
        location,
        hostel: effectiveModule === 'hostel' ? hostel : undefined,
        date,
        image: image || null,
      };

      const res = isEditing
        ? await itemsApi.update(editItem.id, payload)
        : await itemsApi.create(payload);

      toast.success(isEditing ? 'Listing updated successfully!' : 'Item reported successfully!');
      onItemAdded?.(res.item);
      if (!isEditing) {
        resetForm();
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save item.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content item-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {isEditing
              ? '✏️ Edit Item Listing'
              : type === 'lost'
                ? '🔴 Report Lost Item'
                : '🟢 Report Found Item'}
          </h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit} className="item-form">
          <div className="type-toggle">
            <button
              type="button"
              className={`type-btn ${type === 'lost' ? 'active lost' : ''}`}
              onClick={() => setType('lost')}
            >
              🔴 I Lost Something
            </button>
            <button
              type="button"
              className={`type-btn ${type === 'found' ? 'active found' : ''}`}
              onClick={() => setType('found')}
            >
              🟢 I Found Something
            </button>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="form-group">
            <label className="input-label">Title *</label>
            <input
              type="text"
              className="input-field"
              placeholder="e.g., Black HP Laptop Charger"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
            />
          </div>

          <div className="form-group">
            <label className="input-label">Description *</label>
            <textarea
              className="input-field textarea"
              placeholder="Describe the item in detail — color, brand, distinguishing marks, etc."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={1000}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="input-label">Category *</label>
              <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Select category</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.icon} {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="input-label">Date *</label>
              <input
                type="date"
                className="input-field"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                max={new Date().toISOString().split('T')[0]}
              />
            </div>
          </div>

          {effectiveModule === 'hostel' && (
            <div className="form-group">
              <label className="input-label">Hostel *</label>
              <select
                className="input-field"
                value={hostel}
                onChange={(e) => setHostel(e.target.value)}
                disabled={Boolean(lockedHostel && !isEditing)}
              >
                <option value="">Select hostel</option>
                {hostelsForModule.map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </div>
          )}

          <div className="form-group">
            <label className="input-label">
              {type === 'lost' ? 'Last Seen Location' : 'Where Found'} *
            </label>
            <select className="input-field" value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">Select location</option>
              {locations.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="input-label">Photo (optional)</label>
            <div className={`file-upload-container ${imagePreview ? 'has-image' : ''}`}>
              {imagePreview ? (
                <div className="image-preview-wrapper animate-scale-in">
                  <img src={imagePreview} alt="Preview" className="upload-preview-img" />
                  <button
                    type="button"
                    className="remove-upload-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setImage(null);
                      setImagePreview(null);
                    }}
                    title="Remove Photo"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="drag-drop-zone">
                  <input
                    type="file"
                    id="file-upload"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleImageChange}
                    hidden
                  />
                  <div className="upload-icon-container">
                    <span className="cloud-icon">☁️</span>
                  </div>
                  <div className="upload-text-content">
                    <p className="upload-main-text">Choose a file or drag & drop it here</p>
                    <p className="upload-sub-text">JPEG, PNG, WEBP formats up to 5MB</p>
                  </div>
                  <label htmlFor="file-upload" className="browse-btn">
                    Browse File
                  </label>
                </div>
              )}
            </div>
          </div>

          {category === 'documents' && (
            <div className="privacy-warning">
              <span className="warning-icon">⚠️</span>
              <div>
                <strong>Privacy Warning!</strong>
                <p>If you found personal documents (Aadhaar, Passport, PAN, etc.), do NOT upload photos showing full details. Hide/blur sensitive info like address, phone number, and ID numbers. <strong>Violation may result in disciplinary action.</strong></p>
              </div>
            </div>
          )}

          <button type="submit" className="btn-primary submit-btn" disabled={submitting}>
            <span>
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : type === 'lost'
                    ? 'Report Lost Item'
                    : 'Report Found Item'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};

export default ItemModal;
