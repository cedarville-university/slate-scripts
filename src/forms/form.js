import { isEditing } from '../helpers/forms.js'
import { questionValidation } from './validation.js'

export function formControl(
  formSelector,
  {
    onReady = null,
    onSubmit = null,
    onSuccessfulSubmit = null,
    successSelector = '[data-slate-submit-success]',
    successContainer = null,
  } = {},
) {
  const id = crypto.randomUUID()
  const form =
    formSelector instanceof HTMLFormElement
      ? formSelector
      : document.querySelector(formSelector)

  if (!form) throw new Error(`Form could not be found using: ${formSelector}`)
  if (!(form instanceof HTMLFormElement))
    throw new Error('controlForm only operates on form elements')

  let isReady = false
  const watchForSuccess =
    onSuccessfulSubmit == null
      ? null
      : watchSubmitConfirmation(
          form,
          onSuccessfulSubmit,
          successContainer ?? form.parentElement,
          successSelector,
        )

  form.dataset.controlId = id
  form.dataset.control = 'form'

  const editing = isEditing(form)

  const questions = new Map(
    [...form.querySelectorAll('.form_question')]
      .map((question) => [
        question,
        question.querySelector('label,.form_label'),
        question.querySelector('input, textarea, select'),
      ])
      .filter(([, label, input]) => label != null && input != null)
      .map(([question, label, input]) => {
        question.dataset.control = 'question'
        label.dataset.control = 'label'
        input.dataset.control = 'input'

        const style = (styles, applyTo = 'input') => {
          switch (applyTo) {
            case 'question':
              Object.assign(question.style, styles)
              break
            case 'label':
              Object.assign(label.style, styles)
              break
            case 'input':
              Object.assign(input.style, styles)
              break
            default:
              throw new Error(
                'Only question, label, and input are supported using applyTo:' +
                  applyTo,
              )
          }
        }

        const on = (event, handler, options = {}) => {
          input.addEventListener(event, handler, options)

          return () => input.removeEventListener(event, handler)
        }

        const validation = questionValidation({ question, label, input })

        return [
          label.textContent.trim(),
          {
            isEditing,
            question,
            label,
            input,
            style,
            on,
            effect: (fn) => {
              fn?.({ question, label, input, style })
              on('input', (event) => {
                fn?.({ question, label, input, style })
              })
            },
            ...validation,
          },
        ]
      }),
  )

  const submitButton = form.querySelector('button.default')

  if (submitButton) {
    submitButton.addEventListener(
      'click',
      (e) => {
        // run validation first
        if (![...questions].every(([, question]) => question.validate())) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }

        if (onSubmit?.() === false) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
        watchForSuccess?.()
      },
      true,
    )
  }

  return {
    _form: form,
    _submitButton: submitButton,
    _questions: questions,
    _isEditing: editing,
    ready() {
      if (!isReady) {
        isReady = true
        onReady?.({ form })
      }

      return this
    },
    style(styles) {
      Object.assign(form.style, styles)

      return this
    },
    addStyles(content) {
      const style = document.createElement('style')
      style.textContent = `@scope { ${content.trim()} }`

      form.append(style)

      return this
    },
    questions(fn) {
      fn?.(
        (function (questions) {
          return {
            _questions: questions,
            style(styles, applyTo = 'input') {
              Array.from(questions.values()).forEach(({ style }) =>
                style(styles, applyTo),
              )
              return this
            },
          }
        })(questions),
      )

      return this
    },
    question(label, fn) {
      if (!questions.has(label)) return this
      fn?.({
        question: questions.get(label),
        questions,
        isEditing: editing,
      })

      return this
    },
  }
}

function watchSubmitConfirmation(form, callback, container, selector) {
  if (typeof callback !== 'function') {
    throw new TypeError('onSuccessfulSubmit must be a function')
  }
  if (
    !(container instanceof Element) || container === form || !container.contains(form)
  ) {
    throw new TypeError('successContainer must be an ancestor of the form')
  }
  if (typeof selector !== 'string' || !selector.trim()) {
    throw new TypeError('successSelector must be a nonempty CSS selector')
  }
  // Check the selector during registration, before wiring the submit button.
  container.querySelector(selector)

  let existingConfirmations
  const observer = new MutationObserver(() => {
    const confirmation = [...container.querySelectorAll(selector)]
      .find((element) => !existingConfirmations.has(element))
    if (!confirmation) return

    observer.disconnect()
    callback({ form, confirmation })
  })

  return () => {
    observer.disconnect()
    existingConfirmations = new Set(container.querySelectorAll(selector))
    observer.observe(container, { childList: true, subtree: true, attributes: true })
  }
}
